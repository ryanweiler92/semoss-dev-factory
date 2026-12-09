// Rules and shapes shared by the server routes and the browser.
// No imports and only erasable types, so `node --test` can load this file as it is.

// These four mirror semoss-env (VALID_TASK_RE, RESERVED_TASKS, slot_ports); the tool checks again itself.
export const TASK_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/
export const RESERVED_TASKS = ["template", "postgres", "baseline", "main", "default", "admin", "system", "self", "0"]
export const SLOTS = [1, 2, 3]
export const MAIN_PORT = 9090

export function slotPorts(slot: number) {
  return { http: 9090 + 100 * slot, https: 8443 + 100 * slot, debug: 8000 + 100 * slot, redis: 6379 + slot }
}

export const REPO_KEYS = ["semoss", "monolith", "web"] as const
export type RepoKey = (typeof REPO_KEYS)[number]
export type RepoName = "Semoss" | "Monolith" | "SemossWeb"
export const REPO_NAMES: Record<RepoKey, RepoName> = { semoss: "Semoss", monolith: "Monolith", web: "SemossWeb" }

export type JobSummary = {
  id: string
  lane: string | null
  action: string
  title: string
  startedAt: string
  endedAt: string | null
  // interrupted: the runner stopped without finishing (machine restart, killed process)
  status: "running" | "done" | "failed" | "interrupted"
  exitCode: number | null
  lastLine: string
}

export type RepoInfo = {
  name: RepoName
  path: string
  // branch: own worktree on the lane's branch. build-copy: own worktree, no branch, only built from.
  // attached: a worktree the lane was pointed at. main: the main checkout itself.
  role: "branch" | "build-copy" | "attached" | "main"
  branch: string
  dirty: boolean
}

export type Lane = {
  task: string
  mode: "full" | "ui-only"
  state: "ready" | "starting" | "stopped" | "unfinished" | "unknown" | "ui-only"
  slot: number | null
  db: string
  dbShared: boolean
  redis: boolean
  scheduler: boolean
  createdAt: string
  dir: string
  repos: RepoInfo[]
  links: { label: string; url: string }[]
  // SemossWeb has its own worktree but no build, so the lane serves the main server's UI
  servesMainWeb: boolean
  job: JobSummary | null
}

export type ControllerState = {
  root: string
  cli: string
  demo: boolean
  toolFound: boolean
  branchFlag: boolean
  problems: string[]
  mainUp: boolean
  slots: { slot: number; http: number; lane: string | null }[]
  lanes: Lane[]
  // jobs for a lane that does not exist (a create that failed early, or one still in its first seconds)
  strayJobs: JobSummary[]
  setup: {
    runtimeBase: string | null
    postgres: { ok: boolean; template: boolean; error: string }
    runtimeBaseJob: JobSummary | null
    templateJob: JobSummary | null
  }
}

export function taskError(task: string, existing: string[] = []): string | null {
  if (!TASK_RE.test(task)) return "Use lowercase letters, digits, - or _ (32 at most, starting with a letter or digit)."
  if (RESERVED_TASKS.includes(task)) return `"${task}" is a reserved name.`
  // the tool names the database and cookie after the lane with - turned into _
  const norm = (name: string) => name.replace(/-/g, "_")
  const clash = existing.find((name) => norm(name) === norm(task))
  if (clash === task) return `A lane named "${task}" already exists.`
  if (clash) return `Too close to the lane "${clash}": both would use the database semoss_${norm(task)}.`
  return null
}

// A strict subset of git's branch rules; semoss-env asks git itself before it creates anything.
export function branchError(name: string): string | null {
  const ok = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/.test(name) && !/\.\.|\/\/|\/\.|\.lock(\/|$)|[./]$/.test(name) && name !== "HEAD"
  return ok ? null : "Use letters, digits, . _ - and / (no .., and no / or . at the end)."
}

export function refError(ref: string): string | null {
  const ok = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/.test(ref) && !ref.includes("..")
  return ok ? null : "Use a branch, tag or commit, for example origin/dev."
}

export type Step = { tool: "semoss-env" | "make-runtime-base.sh" | "make-template-db.sh"; args: string[] }
export type Plan = { lane: string | null; action: string; title: string; steps: Step[] }

// Turns a request body into the exact commands to run. Everything from the browser is checked here;
// values only ever become separate arguments, never part of a shell string.
export function planJob(raw: unknown, kit: { branchFlag: boolean }): Plan | { error: string } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const action = typeof input.action === "string" ? input.action : ""
  if (action === "setup-runtime-base")
    return { lane: null, action, title: "Make the runtime base", steps: [{ tool: "make-runtime-base.sh", args: [] }] }
  if (action === "setup-template-db")
    return { lane: null, action, title: "Make the template database", steps: [{ tool: "make-template-db.sh", args: [] }] }

  const task = typeof input.task === "string" ? input.task : ""
  const badTask = taskError(task)
  if (badTask) return { error: `Lane name: ${badTask}` }
  const cli = (...args: string[]): Step => ({ tool: "semoss-env", args })
  const one = (title: string, ...args: string[]): Plan => ({ lane: task, action, title, steps: [cli(...args)] })

  if (action === "up") return one(`Start ${task}`, "up", task)
  if (action === "down") return one(`Stop ${task}`, "down", task)
  if (action === "reload") return one(`Reload ${task}`, "reload", task)
  if (action === "reload-full") return one(`Rebuild ${task} in full`, "reload", task, "--full")
  if (action === "reset-data") return one(`Reset the data of ${task}`, "reset-data", task)
  // --yes: the tool would otherwise wait for a typed answer; the page has already asked
  if (action === "rm") return one(`Remove ${task}`, "rm", task, "--yes", ...(input.force === true ? ["--force"] : []))
  if (action !== "new") return { error: "Unknown action." }

  if (input.mode !== "full" && input.mode !== "ui-only") return { error: "Unknown lane type." }
  const full = input.mode === "full"
  const asked = Array.isArray(input.repos) ? input.repos : []
  if (asked.some((key) => !REPO_KEYS.includes(key as RepoKey))) return { error: "Unknown repo." }
  const repos = REPO_KEYS.filter((key) => asked.includes(key))
  if (!full && repos.join() !== "web") return { error: "A UI-only lane has SemossWeb and nothing else." }

  const from = typeof input.from === "string" ? input.from : ""
  const badFrom = refError(from)
  if (badFrom) return { error: `Start from: ${badFrom}` }

  const args = ["new", task, "--mode", input.mode, "--from", from]
  if (repos.length) {
    args.push("--repos", repos.join(","))
    const branch = typeof input.branch === "string" && input.branch ? input.branch : `lane/${task}`
    if (branch !== `lane/${task}`) {
      const badBranch = branchError(branch)
      if (badBranch) return { error: `Branch name: ${badBranch}` }
      if (!kit.branchFlag) return { error: `This copy of semoss-env cannot name branches; it always uses lane/${task}.` }
      args.push("--branch", branch)
    }
  }
  if (input.fetch === true) args.push("--fetch")
  if (full) {
    args.push("--db", input.sharedDb === true ? "shared" : "isolated", "--redis", input.redis === false ? "off" : "on")
    if (input.withScheduler === true) args.push("--with-scheduler")
  }
  const start = full && input.start !== false
  return {
    lane: task,
    action,
    title: start ? `Create and start ${task}` : `Create ${task}`,
    steps: start ? [cli(...args), cli("up", task)] : [cli(...args)],
  }
}

// True when `ps` output holds a Tomcat JVM whose catalina.base is exactly this folder (the tool's own test).
export function tomcatRunning(psOutput: string, base: string): boolean {
  const marker = `-Dcatalina.base=${base}`
  return psOutput.split("\n").some((line) => {
    if (!line.includes("org.apache.catalina.startup.Bootstrap")) return false
    const at = line.indexOf(marker)
    return at !== -1 && (at + marker.length === line.length || /\s/.test(line[at + marker.length]))
  })
}

export type LogFile = { name: string; path: string }
// One read of a lane's logs: the files it has, and the text of one of them from where the last read ended.
// `skipped`: this read jumped ahead in the file, so there are lines before `text` that were never sent.
export type LogPart = { files: LogFile[]; file: string | null; text: string; next: number; skipped: boolean }

// The log files worth listing, the two a developer reads most first. Tomcat starts a new dated file every
// day; only the newest of each kind counts, under its name without the date.
export function pickLogs(names: string[]): { name: string; file: string }[] {
  const newest = new Map<string, string>()
  for (const file of names) {
    if (!/^[^.].*\.(log|out|txt)$/.test(file)) continue
    const name = file.replace(/\.\d{4}-\d{2}-\d{2}(?=\.)/, "")
    if (file > (newest.get(name) ?? "")) newest.set(name, file)
  }
  const rank = (name: string) => ["catalina.out", "semossLog.log"].indexOf(name) + 1 || 3
  return [...newest].map(([name, file]) => ({ name, file })).sort((a, b) => rank(a.name) - rank(b.name) || (a.name < b.name ? -1 : 1))
}

// Where the next read of a log starts. A log is opened `tail` bytes before its end. A reader that is more
// than `limit` behind, or whose file was replaced by a shorter one, goes to the end again.
export function logStart(from: number | null, size: number, tail: number, limit: number): { start: number; skipped: boolean } {
  if (from !== null && from >= 0 && from <= size && size - from <= limit) return { start: from, skipped: false }
  const start = Math.max(0, size - tail)
  return { start, skipped: start > 0 }
}

// Reads the machine paths out of semoss-env's own header (`NAME = Path("...")`, `NAME = OTHER / "a" / "b"`,
// `NAME = "text"`), so this app never keeps a second copy of them.
export function cliConstants(source: string): Record<string, string> {
  const found: Record<string, string> = {}
  for (const line of source.split("\n")) {
    const assign = line.match(/^([A-Z][A-Z0-9_]*) = (.+)$/)
    if (!assign) continue
    const [, name, value] = assign
    const literal = value.match(/^(?:Path\()?"([^"]*)"\)?$/)
    const joined = value.match(/^([A-Z][A-Z0-9_]*)((?: \/ "[^"]*")+)$/)
    if (literal) found[name] = literal[1]
    else if (joined && found[joined[1]] !== undefined)
      found[name] = [found[joined[1]], ...joined[2].split(" / ").filter(Boolean).map((part) => part.slice(1, -1))].join("/")
  }
  return found
}

// The note to paste to an agent that should work in this lane instead of the main checkouts.
export function agentInstructions(lane: Lane, cli: string): string {
  const mine = lane.repos.filter((repo) => repo.role === "branch" || repo.role === "attached")
  const buildOnly = lane.repos.filter((repo) => repo.role === "build-copy").map((repo) => repo.name)
  const lines = [`Work in lane "${lane.task}", not in the main checkouts.`, ""]

  if (mine.length) {
    lines.push("- Code: edit only in these folders (each is its own git worktree):")
    for (const repo of mine) lines.push(`    ${repo.name}: ${repo.path} (branch ${repo.branch})`)
  } else {
    lines.push("- Code: this lane has no folder of its own to edit. Ask me before changing any code.")
  }
  lines.push(
    "  Do not touch the main checkouts; another agent is working there. Paths in your notes and in",
    "  the collab map mean the main checkout, so translate them to the lane folders."
  )
  if (buildOnly.length)
    lines.push(`- Not yours to edit: ${buildOnly.join(" and ")} in this lane ${buildOnly.length > 1 ? "are build-only copies" : "is a build-only copy"}.`)

  if (lane.mode === "ui-only") {
    lines.push(
      "- Server: this lane has no server of its own. I start its dev server, and it talks to the main",
      `  server on :${MAIN_PORT}: ${cli} ui ${lane.task} --package collaboration --backend 0`
    )
  } else {
    const http = lane.slot ? slotPorts(lane.slot).http : null
    if (lane.state === "ready" && http)
      lines.push(
        `- Server: this lane runs on http://localhost:${http}`,
        `  (UI: http://${lane.task}.localhost:${http}/SemossWeb/packages/client/dist/). Never test against :${MAIN_PORT}.`
      )
    else
      lines.push(`- Server: this lane is not running right now. Ask me to start it and I will give you its address. Never test against :${MAIN_PORT}.`)
    lines.push(
      `- Logs: ${lane.dir}/tomcat/logs/semossLog.log and catalina.out.`,
      `- Config and data: ${lane.dir}/runtime (its own RDF_Map.prop and database copies).`,
      `- Compile checks: use the lane's own build under ${lane.dir}/tomcat/releases/current/WEB-INF, not the main Tomcat.`,
      "- You cannot build or restart the lane. When edits are ready to try, tell me and I will reload it",
      `  (Reload in the lanes page, or: ${cli} reload ${lane.task}).`
    )
  }
  lines.push("- No commits or branches; I do those.", "", "Task: <what you want done>")
  return lines.join("\n")
}
