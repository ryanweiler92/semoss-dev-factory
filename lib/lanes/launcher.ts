// The machine side of starting an agent: what is installed, the saved choice, and running the commands that
// lib/lanes/launch.ts planned. macOS only. Under `pnpm demo` nothing is probed or opened.
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { DEMO, ENVS_DIR, LAUNCH_DIR, PREFS_FILE } from "./config"
import { AGENTS, type AgentKey, type Plan, type Prefs, type Step, WHERES, type WhereKey, launcherScript, planLaunch, prefsOf } from "./launch"

const APP_DIRS = ["/Applications", "/System/Applications", "/System/Applications/Utilities", path.join(os.homedir(), "Applications")]
const hasApp = (name: string) => APP_DIRS.some((dir) => fs.existsSync(path.join(dir, `${name}.app`)))

function which(bin: string): string | null {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue
    const found = path.join(dir, bin)
    try {
      fs.accessSync(found, fs.constants.X_OK)
      if (fs.statSync(found).isFile()) return found
    } catch {}
  }
  return null
}

export type Detected = {
  supported: boolean
  agents: { key: AgentKey; label: string; found: boolean; desktop: boolean }[]
  wheres: { key: WhereKey; label: string; found: boolean }[]
  prefs: Prefs
  // what the choice is when nothing is saved
  fallback: { agent: AgentKey | null; where: WhereKey | null }
}

export function readPrefs(): Prefs {
  try {
    return prefsOf(JSON.parse(fs.readFileSync(PREFS_FILE, "utf8")))
  } catch {
    return { agent: null, where: null }
  }
}

export function writePrefs(prefs: Prefs) {
  fs.mkdirSync(path.dirname(PREFS_FILE), { recursive: true })
  fs.writeFileSync(`${PREFS_FILE}.tmp`, JSON.stringify(prefs, null, 2) + "\n")
  fs.renameSync(`${PREFS_FILE}.tmp`, PREFS_FILE)
}

export function detect(): Detected {
  if (DEMO) {
    return {
      supported: true,
      agents: AGENTS.map((agent) => ({ key: agent.key, label: agent.label, found: true, desktop: true })),
      wheres: WHERES.map((where) => ({ key: where.key, label: where.label, found: true })),
      prefs: readPrefs(),
      fallback: { agent: "claude", where: "herdr" },
    }
  }
  const supported = process.platform === "darwin"
  const agents = AGENTS.map((agent) => ({ key: agent.key, label: agent.label, found: Boolean(which(agent.bin)), desktop: supported && hasApp(agent.app) }))
  const wheres = WHERES.map((where) => ({
    key: where.key,
    label: where.label,
    found:
      supported &&
      (where.key === "herdr" ? Boolean(which("hc")) && hasApp("Herdr") : where.key === "desktop" ? agents.some((agent) => agent.desktop) : hasApp(where.app)),
  }))
  // the terminal this page was started from is the best guess for where its user works
  const known: Record<string, WhereKey> = { ghostty: "ghostty", "iTerm.app": "iterm", Apple_Terminal: "terminal", WarpTerminal: "warp", WezTerm: "wezterm" }
  const current = known[process.env.TERM_PROGRAM ?? ""] ?? null
  const order: WhereKey[] = [...(current ? [current] : []), "herdr", "ghostty", "warp", "iterm", "wezterm", "kitty", "alacritty", "terminal"]
  const fallback = {
    agent: agents.find((agent) => agent.found)?.key ?? null,
    where: order.find((key) => wheres.find((where) => where.key === key)?.found) ?? null,
  }
  return { supported, agents, wheres, prefs: readPrefs(), fallback }
}

// the shell the agent runs in: the user's own (an absolute path that exists), else the macOS default
function loginShell(): string {
  const own = process.env.SHELL ?? ""
  return path.isAbsolute(own) && fs.existsSync(own) ? own : "/bin/zsh"
}

/** Writes the prompt and the launcher for one start and returns the commands. Nothing is run yet. */
export function prepare(task: string, prompt: string, agent: AgentKey, where: WhereKey): { plan: Plan; dir: string } | { error: string } {
  const dir = path.join(ENVS_DIR, task)
  const folder = path.join(LAUNCH_DIR, task)
  const promptFile = path.join(folder, "prompt.md")
  const launcher = path.join(folder, "launch.command")
  const bins: Parameters<typeof planLaunch>[0]["bins"] = DEMO
    ? { claude: "claude", codex: "codex", antigravity: "agy", hc: "hc", herdrApp: "herdr-app" }
    : { claude: which("claude") ?? undefined, codex: which("codex") ?? undefined, antigravity: which("agy") ?? undefined, hc: which("hc") ?? undefined, herdrApp: which("herdr-app") ?? undefined }
  const bin = bins[agent]
  if (!bin) return { error: `${AGENTS.find((found) => found.key === agent)!.label} was not found on this machine.` }

  const plan = planLaunch({ agent, where, task, dir, launcher, promptFile, prompt, bins, suffix: randomBytes(2).toString("hex") })
  if ("error" in plan) return plan
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
  fs.writeFileSync(promptFile, prompt.endsWith("\n") ? prompt : prompt + "\n", { mode: 0o600 })
  fs.writeFileSync(launcher, launcherScript({ agent, bin, dir, promptFile, path: process.env.PATH ?? "/usr/bin:/bin", task, shell: loginShell() }), { mode: 0o700 })
  return { plan, dir }
}

function run(step: Step): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(step.cmd, step.args, { stdio: ["pipe", "ignore", "pipe"], detached: true })
    let stderr = ""
    child.stderr.on("data", (chunk) => (stderr += chunk))
    child.on("error", (error) => resolve(error.message))
    child.on("close", (code) => resolve(code === 0 ? null : stderr.trim().split("\n").pop() || `${path.basename(step.cmd)} stopped with code ${code}.`))
    child.stdin.on("error", () => {})
    child.stdin.end(step.stdin ?? "")
    // an app launcher that stays in the foreground has still done its job
    setTimeout(() => {
      child.unref()
      resolve(null)
    }, 8000).unref()
  })
}

/** Runs the steps in order; the first that fails stops the rest. Demo: runs nothing. */
export async function start(plan: Plan): Promise<string | null> {
  if (DEMO) return null
  for (const step of plan.steps) {
    if (step.delayMs) await new Promise((done) => setTimeout(done, step.delayMs))
    const failed = await run(step)
    if (failed) return failed
  }
  return null
}

export type Run = { at: string; agent: AgentKey; where: WhereKey; note: string }

/** One line per agent start, kept with the lane's launch files: <lanes root>/agent-launch/<lane>/runs.jsonl */
export function recordRun(task: string, run: Omit<Run, "at">) {
  try {
    fs.appendFileSync(path.join(LAUNCH_DIR, task, "runs.jsonl"), JSON.stringify({ at: new Date().toISOString(), ...run }) + "\n", { mode: 0o600 })
  } catch {} // the agent is already open; a missing record is not worth failing for
}

/** Newest first, at most 20. */
export function readRuns(task: string): Run[] {
  try {
    return fs
      .readFileSync(path.join(LAUNCH_DIR, task, "runs.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-20)
      .flatMap((line) => {
        try {
          const found = JSON.parse(line) as Run
          return typeof found.at === "string" && typeof found.note === "string" ? [found] : []
        } catch {
          return []
        }
      })
      .reverse()
  } catch {
    return []
  }
}
