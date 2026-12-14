// Builds the page's whole picture: which lanes exist, what each is doing, what is free.
import fs from "node:fs"
import path from "node:path"

import { CLI, DEMO, ENVS_DIR, INSTRUCTIONS_DIR, LANES_ROOT, kit } from "./config"
import { keepInstructions } from "./instructions"
import { pruneIssueLinks, readIssueLink } from "./issue-links"
import { listJobs } from "./jobs"
import {
  type ControllerState,
  type JobSummary,
  type Lane,
  REPO_NAMES,
  type RepoInfo,
  type RepoKey,
  type RepoName,
  SLOTS,
  TASK_RE,
  agentInstructions,
  slotPorts,
  tomcatRunning,
} from "./logic"
import { probes } from "./probes"

// `git status` in a checkout the size of Semoss takes about a second, and the page asks every few seconds.
const cache = new Map<string, { at: number; value: Promise<unknown> }>()
function cached<T>(key: string, ms: number, read: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < ms) return hit.value as Promise<T>
  for (const [old, entry] of cache) if (now - entry.at > 60_000) cache.delete(old)
  const value = read()
  cache.set(key, { at: now, value })
  return value
}

const readText = (name: string) => {
  try {
    return fs.readFileSync(name, "utf8")
  } catch {
    return ""
  }
}

export function listTasks(): string[] {
  try {
    return fs.readdirSync(ENVS_DIR).filter((name) => fs.existsSync(path.join(ENVS_DIR, name, "env.json")))
  } catch {
    return []
  }
}

// The parts of semoss-env's env.json this page shows.
type Meta = {
  mode?: string
  checkout?: string
  provisioned?: boolean
  slot?: number | null
  dbMode?: string
  dbPlan?: Record<string, string>
  postgresDb?: string
  redis?: boolean
  withScheduler?: boolean
  createdAt?: string
  repos?: Partial<Record<RepoName, { path: string; managed?: boolean; branchCreated?: string | null }>>
}

/** Where a lane keeps one of its repos, as its env.json says; null when there is no such lane or repo. */
export function lanePath(task: string, repo: string): string | null {
  if (!TASK_RE.test(task) || !Object.values(REPO_NAMES).includes(repo as RepoName)) return null
  try {
    const meta: Meta = JSON.parse(fs.readFileSync(path.join(ENVS_DIR, task, "env.json"), "utf8"))
    return meta.repos?.[repo as RepoName]?.path ?? null
  } catch {
    return null
  }
}

async function readLane(task: string, ps: string | null, job: JobSummary | null, constants: Record<string, string>): Promise<Lane | null> {
  const dir = path.join(ENVS_DIR, task)
  let meta: Meta
  try {
    meta = JSON.parse(fs.readFileSync(path.join(dir, "env.json"), "utf8"))
  } catch {
    return null // being written or removed right now; it is back on the next read
  }
  const full = meta.mode === "full"
  const slot = meta.slot ? Number(meta.slot) : null
  const tomcat = path.join(dir, "tomcat")
  const running = full && ps !== null && fs.existsSync(tomcat) && tomcatRunning(ps, fs.realpathSync(tomcat))
  const ready = running && slot !== null && (await probes.ready(slotPorts(slot).http))
  const state: Lane["state"] = !full ? "ui-only" : !meta.provisioned ? "unfinished" : ps === null ? "unknown" : ready ? "ready" : running ? "starting" : "stopped"

  const mainCheckouts: Record<RepoName, string | undefined> = { Semoss: constants.BASE_SEMOSS, Monolith: constants.BASE_MONOLITH, SemossWeb: constants.BASE_SEMOSSWEB }
  const repos = await Promise.all(
    (["Semoss", "Monolith", "SemossWeb"] as const).flatMap((name) => {
      const info = meta.repos?.[name]
      if (!info) return []
      const role: RepoInfo["role"] = info.branchCreated ? "branch" : info.managed ? "build-copy" : info.path === mainCheckouts[name] ? "main" : "attached"
      // the main checkout is not this lane's business; a finished command means the cached answer may be stale
      const git = role === "main" ? { branch: "", dirty: false } : cached(`git:${info.path}:${job?.id}:${job?.status}`, 20_000, () => probes.git(info.path))
      return [Promise.resolve(git).then((found): RepoInfo => ({ name, path: info.path, role, branchCreated: info.branchCreated ?? null, ...found }))]
    })
  )

  const links: Lane["links"] = []
  // What this lane's Tomcat serves as /SemossWeb: semoss-env points it at the main build while the lane's own has none.
  const docBase = readText(path.join(tomcat, "conf/Catalina/localhost/SemossWeb.xml")).match(/docBase="([^"]+)"/)?.[1]
  const ownWeb = repos.find((repo) => repo.name === "SemossWeb" && repo.role !== "main")
  if (state === "ready" && slot !== null && docBase) {
    const { http, https } = slotPorts(slot)
    const built = (pkg: string) => fs.existsSync(path.join(docBase, "packages", pkg, "dist/index.html"))
    if (built("client")) links.push({ label: "Client", url: `http://${task}.localhost:${http}/SemossWeb/packages/client/dist/` })
    if (built("collaboration") && constants.MS_HOST)
      links.push({ label: "Collaboration", url: `https://${constants.MS_HOST}:${https}/SemossWeb/packages/collaboration/dist/#/login` })
    if (built("playground")) links.push({ label: "Playground", url: `http://${task}.localhost:${http}/SemossWeb/packages/playground/dist/` })
  }

  return {
    task,
    mode: full ? "full" : "ui-only",
    checkout: meta.checkout === "clone" ? "clone" : "worktree",
    state,
    slot,
    db: meta.postgresDb ?? "",
    dbShared: meta.dbMode === "shared",
    sharedSchemas: Object.entries(meta.dbPlan ?? {})
      .filter(([name, setting]) => setting === "shared" && /^[a-z0-9_]{1,63}$/.test(name))
      .map(([name]) => name),
    redis: meta.redis !== false,
    scheduler: meta.withScheduler === true,
    createdAt: meta.createdAt ?? "",
    dir,
    repos,
    links,
    servesMainWeb: Boolean(full && ownWeb && docBase && docBase !== ownWeb.path),
    job,
    instructions: null, // readState fills this in
    issue: readIssueLink(task),
  }
}

// On globalThis, so there is one timer per server even after a hot reload.
const booked = globalThis as { lanesNextRead?: ReturnType<typeof setTimeout> }

export async function readState(): Promise<ControllerState> {
  const { found, branchFlag, checkoutFlag, prFlag, syncConfigFlag, constants, configError } = kit()
  const jobs = listJobs() // newest first
  const latest = (match: (job: JobSummary) => boolean) => jobs.find(match) ?? null
  const templateJob = latest((job) => job.action === "setup-template-db")

  const [ps, mainUp, postgres] = await Promise.all([
    probes.ps(),
    probes.mainUp(),
    cached(`postgres:${templateJob?.id}:${templateJob?.status}`, 30_000, () => probes.postgres(constants)),
  ])
  const lanes = (await Promise.all(listTasks().map((task) => readLane(task, ps, latest((job) => job.lane === task), constants))))
    .filter((lane) => lane !== null)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  // Every read brings the instruction files in line with the lanes. A half-made lane gets none: there is nothing to work in yet.
  const finished = lanes.filter((lane) => lane.state !== "unfinished")
  const files = keepInstructions(INSTRUCTIONS_DIR, new Map(finished.map((lane) => [lane.task, agentInstructions(lane, CLI)])))
  for (const lane of lanes) lane.instructions = files.get(lane.task) ?? null
  // A tab that is out of view stops asking, but a lane's file has to turn right when a command ends.
  // So while a command runs, each read books the next one (not for ever: a command that hangs is left alone).
  clearTimeout(booked.lanesNextRead)
  if (jobs.some((job) => job.status === "running" && Date.now() - Date.parse(job.startedAt) < 30 * 60_000)) {
    booked.lanesNextRead = setTimeout(() => void readState().catch(() => {}), 3000)
    booked.lanesNextRead.unref()
  }

  const exists = new Set(lanes.map((lane) => lane.task))
  pruneIssueLinks(exists)
  const stillNews = (job: JobSummary) => job.status === "running" || (job.status !== "done" && Date.now() - Date.parse(job.endedAt ?? job.startedAt) < 15 * 60_000)
  const strayJobs = jobs.filter((job, index) => job.lane !== null && !exists.has(job.lane) && jobs.findIndex((other) => other.lane === job.lane) === index && stillNews(job))

  const problems: string[] = []
  if (!found) problems.push(`The lane tool was not found at ${CLI}. Set LANES_ROOT to your .lanes folder and restart this server.`)
  else if (configError) problems.push(configError)
  if (found && ps === null) problems.push("This server cannot read the list of running processes, so it cannot tell which lanes are running.")

  let runtimeBase: string | null = null
  try {
    runtimeBase = fs.statSync(path.join(LANES_ROOT, "runtime-base")).mtime.toISOString()
  } catch {}

  return {
    root: LANES_ROOT,
    cli: CLI,
    demo: DEMO,
    toolFound: found,
    branchFlag,
    checkoutFlag,
    syncConfigFlag,
    prFlag,
    problems,
    mainUp,
    slots: SLOTS.map((slot) => ({
      slot,
      http: slotPorts(slot).http,
      lane: lanes.find((lane) => lane.slot === slot && (lane.state === "ready" || lane.state === "starting"))?.task ?? null,
    })),
    lanes,
    strayJobs,
    setup: { runtimeBase, postgres, runtimeBaseJob: latest((job) => job.action === "setup-runtime-base"), templateJob },
  }
}

/** Branch names per repo, for the "start from" suggestions and the "already exists" hint. */
export async function readRefs(): Promise<Record<RepoKey, string[]>> {
  const { constants } = kit()
  const read = (repo: string | undefined) => (repo ? probes.refs(repo) : Promise.resolve([]))
  const [semoss, monolith, web] = await Promise.all([read(constants.BASE_SEMOSS), read(constants.BASE_MONOLITH), read(constants.BASE_SEMOSSWEB)])
  return { semoss, monolith, web }
}
