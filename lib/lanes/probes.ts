// Everything this app learns from the live machine (processes, ports, git, Postgres) goes through here,
// so `pnpm demo` can swap in stand-ins and never touch a real lane.
import { execFile } from "node:child_process"
import fs from "node:fs"
import net from "node:net"
import path from "node:path"
import { promisify } from "node:util"

import { DEMO, ENVS_DIR, LANES_ROOT } from "./config"
import { MAIN_PORT } from "./logic"

const run = promisify(execFile)

export type GitInfo = { branch: string; dirty: boolean }
export type PostgresInfo = { ok: boolean; template: boolean; error: string }
type Probes = {
  /** `ps` output, or null when processes cannot be read (then no lane state is guessed) */
  ps(): Promise<string | null>
  /** is the SEMOSS server on this port up and finished starting */
  ready(port: number): Promise<boolean>
  mainUp(): Promise<boolean>
  git(repo: string): Promise<GitInfo>
  refs(repo: string): Promise<string[]>
  postgres(constants: Record<string, string>): Promise<PostgresInfo>
}

const firstLine = (error: unknown) => {
  const { stderr, message } = error as { stderr?: string; message?: string }
  return (stderr || message || "unknown error").trim().split("\n")[0]
}

const real: Probes = {
  async ps() {
    try {
      // the same listing semoss-env reads
      return (await run("/bin/ps", ["-axww", "-o", "pid=,args="], { maxBuffer: 32 * 1024 * 1024 })).stdout
    } catch {
      return null
    }
  },
  async ready(port) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/Monolith/health/ready`, { cache: "no-store", signal: AbortSignal.timeout(1500) })
      return response.ok && /"startupComplete"\s*:\s*true/.test(await response.text())
    } catch {
      return false
    }
  },
  // "something listens on :9090", the same test make-runtime-base.sh uses before it refuses to run
  mainUp: () =>
    new Promise((resolve) => {
      const socket = net.connect({ host: "127.0.0.1", port: MAIN_PORT })
      const done = (up: boolean) => {
        socket.destroy()
        resolve(up)
      }
      socket.setTimeout(500, () => done(false))
      socket.once("connect", () => done(true))
      socket.once("error", () => done(false))
    }),
  async git(repo) {
    if (!fs.existsSync(repo)) return { branch: "missing", dirty: false }
    const git = async (...args: string[]) => (await run("git", args, { cwd: repo, maxBuffer: 32 * 1024 * 1024 })).stdout.trim()
    try {
      const [branch, sha, changes] = await Promise.all([git("branch", "--show-current"), git("rev-parse", "--short", "HEAD"), git("status", "--porcelain")])
      return { branch: branch || `detached@${sha}`, dirty: changes !== "" }
    } catch {
      return { branch: "unknown", dirty: false }
    }
  },
  async refs(repo) {
    try {
      const { stdout } = await run("git", ["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes/origin"], { cwd: repo, maxBuffer: 32 * 1024 * 1024 })
      return stdout.split("\n").filter((ref) => ref && ref !== "origin/HEAD" && ref !== "origin")
    } catch {
      return []
    }
  },
  async postgres(constants) {
    const template = constants.PG_TEMPLATE ?? ""
    if (!constants.PG_BIN || !/^[a-z_]+$/.test(template)) return { ok: false, template: false, error: "The Postgres path is not set in semoss-env." }
    try {
      // the same question semoss-env asks before it clones a lane database
      const { stdout } = await run(
        path.join(constants.PG_BIN, "psql"),
        ["-h", "localhost", "-U", "postgres", "-tAc", `SELECT 1 FROM pg_database WHERE datname = '${template}';`],
        { timeout: 5000, env: { ...process.env, PGCONNECT_TIMEOUT: "3" } }
      )
      return { ok: true, template: stdout.trim() === "1", error: "" }
    } catch (error) {
      return { ok: false, template: false, error: firstLine(error) }
    }
  },
}

// Stand-ins for `pnpm demo`: scripts/demo.mjs and its fake semoss-env keep demo-state.json up to date.
type DemoState = { mainUp: boolean; running: Record<string, { ready: boolean; port: number }>; git: Record<string, GitInfo>; refs: string[] }
const demoState = (): DemoState => JSON.parse(fs.readFileSync(path.join(LANES_ROOT, "demo-state.json"), "utf8"))
const demo: Probes = {
  async ps() {
    const java = (task: string) => `4242 /usr/bin/java -Dcatalina.base=${fs.realpathSync(path.join(ENVS_DIR, task, "tomcat"))} org.apache.catalina.startup.Bootstrap start`
    return Object.keys(demoState().running).map(java).join("\n")
  },
  ready: async (port) => Object.values(demoState().running).some((lane) => lane.port === port && lane.ready),
  mainUp: async () => demoState().mainUp,
  git: async (repo) => demoState().git[repo] ?? { branch: "missing", dirty: false },
  refs: async () => demoState().refs,
  postgres: async () => ({ ok: true, template: true, error: "" }),
}

export const probes = DEMO ? demo : real
