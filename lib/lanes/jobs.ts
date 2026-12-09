// A job is one click's worth of lane commands. Its whole record lives in files under <lanes>/ui-jobs:
//   <id>.json  what to run (written here)      <id>.log   the commands' output
//   <id>.beat  the runner's heartbeat          <id>.exit  the result, once it is over
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { CLI, JOBS_DIR, LANES_ROOT } from "./config"
import type { JobSummary, Plan } from "./logic"

const RUNNER = path.join(/* turbopackIgnore: true */ process.cwd(), "lib/lanes/job-runner.mjs")
const KEEP = 40
export const CHUNK = 512 * 1024
const ID_RE = /^[a-z0-9]+-[a-f0-9]{6}$/

type JobRecord = Pick<JobSummary, "id" | "lane" | "action" | "title" | "startedAt"> & { cwd: string; steps: { cmd: string; args: string[] }[] }

const file = (id: string, ext: string) => path.join(JOBS_DIR, `${id}.${ext}`)
const readJson = (name: string) => {
  try {
    return JSON.parse(fs.readFileSync(name, "utf8"))
  } catch {
    return null
  }
}
const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM"
  }
}

function lastLine(id: string): string {
  try {
    const fd = fs.openSync(file(id, "log"), "r")
    try {
      const size = fs.fstatSync(fd).size
      const tail = Buffer.alloc(Math.min(size, 4096))
      fs.readSync(fd, tail, 0, tail.length, size - tail.length)
      return tail.toString("utf8").trimEnd().split("\n").pop()?.trim() ?? ""
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ""
  }
}

function summarize(record: JobRecord): JobSummary {
  const exit = readJson(file(record.id, "exit")) as { exitCode: number; endedAt: string } | null
  let status: JobSummary["status"] = exit ? (exit.exitCode === 0 ? "done" : "failed") : "running"
  if (!exit) {
    // no result yet: running only while the runner's heartbeat is fresh (or it has barely had time to write one)
    let beatAt = Date.parse(record.startedAt)
    let pid = 0
    try {
      beatAt = Math.max(beatAt, fs.statSync(file(record.id, "beat")).mtimeMs)
      pid = Number(fs.readFileSync(file(record.id, "beat"), "utf8"))
    } catch {}
    const silentFor = Date.now() - beatAt
    // a stale heartbeat is fine if the machine was only asleep: no restart since, and the runner is still there
    const asleep = pid > 0 && os.uptime() * 1000 > silentFor && alive(pid)
    if (silentFor > 20_000 && !asleep) status = "interrupted"
  }
  const { id, lane, action, title, startedAt } = record
  return { id, lane, action, title, startedAt, endedAt: exit?.endedAt ?? null, status, exitCode: exit?.exitCode ?? null, lastLine: status === "done" ? "" : lastLine(id) }
}

/** Newest first. */
export function listJobs(): JobSummary[] {
  let names: string[] = []
  try {
    names = fs.readdirSync(JOBS_DIR)
  } catch {}
  return names
    .filter((name) => name.endsWith(".json"))
    .sort()
    .reverse()
    .map((name) => readJson(path.join(JOBS_DIR, name)) as JobRecord | null)
    .filter((record) => record !== null)
    .map(summarize)
}

// Lane servers inherit this environment, so they must not see what `next` and pnpm put in ours:
// NODE_ENV=production under `next start` would, for one, make a pnpm install inside SEMOSS skip dev packages.
function childEnv() {
  const env: Record<string, string | undefined> = { PYTHONUNBUFFERED: "1" }
  for (const [name, value] of Object.entries(process.env)) {
    if (["NODE_ENV", "NODE_OPTIONS", "PORT", "INIT_CWD"].includes(name) || /^(npm_|pnpm_|NEXT_|__NEXT|TURBOPACK)/i.test(name)) continue
    env[name] = value
  }
  env.PATH = (process.env.PATH ?? "")
    .split(":")
    .filter((dir) => !dir.startsWith(process.cwd()))
    .join(":")
  return env as NodeJS.ProcessEnv
}

export function startJob(plan: Plan): JobSummary | { error: string } {
  fs.mkdirSync(JOBS_DIR, { recursive: true })
  const jobs = listJobs()
  // one command at a time per lane (and per setup script); different lanes may run side by side, as the tool allows
  const clash = jobs.find((job) => job.status === "running" && (plan.lane ? job.lane === plan.lane : job.action === plan.action))
  if (clash) return { error: `"${clash.title}" is still running.` }

  // base-36 time first, so sorting names sorts by start time
  const id = `${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`
  const steps = plan.steps.map((step) =>
    step.tool === "semoss-env" ? { cmd: CLI, args: step.args } : { cmd: "/bin/bash", args: [path.join(LANES_ROOT, "scripts", step.tool)] }
  )
  const record: JobRecord = { id, lane: plan.lane, action: plan.action, title: plan.title, startedAt: new Date().toISOString(), cwd: LANES_ROOT, steps }
  fs.writeFileSync(file(id, "json"), JSON.stringify(record, null, 2))
  fs.writeFileSync(file(id, "log"), "")
  spawn(process.execPath, [RUNNER, path.join(JOBS_DIR, id)], { detached: true, stdio: "ignore", env: childEnv() }).unref()

  for (const old of jobs.slice(KEEP)) for (const ext of ["json", "log", "beat", "exit"]) fs.rmSync(file(old.id, ext), { force: true })
  return summarize(record)
}

/** Up to CHUNK bytes of a file from byte `from` on, in whole lines while the file is still `growing`. */
export function readChunk(name: string, from: number, growing: boolean): { text: string; next: number } {
  let chunk = Buffer.alloc(0)
  try {
    const fd = fs.openSync(name, "r")
    try {
      const size = fs.fstatSync(fd).size
      const start = Math.min(Math.max(0, from), size)
      chunk = Buffer.alloc(Math.min(size - start, CHUNK))
      fs.readSync(fd, chunk, 0, chunk.length, start)
      from = start
    } finally {
      fs.closeSync(fd)
    }
  } catch {}
  // stop at the last line break: a half-written line (or half a character) waits for the next read
  const lineEnd = chunk.lastIndexOf(0x0a) + 1
  if (lineEnd > 0 && (growing || chunk.length === CHUNK)) chunk = chunk.subarray(0, lineEnd)
  else if (lineEnd === 0 && growing && chunk.length < CHUNK) chunk = Buffer.alloc(0)
  return { text: chunk.toString("utf8"), next: from + chunk.length }
}

/** Output from byte `from` on, in whole lines while the job is still writing. */
export function readJob(id: string, from: number): { job: JobSummary; text: string; next: number } | null {
  const record = ID_RE.test(id) ? (readJson(file(id, "json")) as JobRecord | null) : null
  if (!record) return null
  const job = summarize(record)
  return { job, ...readChunk(file(id, "log"), from, job.status === "running") }
}
