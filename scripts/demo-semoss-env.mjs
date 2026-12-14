// Stand-in for semoss-env, used only by `pnpm demo` (scripts/demo.mjs wires it in as .demo/lanes/bin/semoss-env).
// It prints what the real tool prints and keeps each lane's env.json plus demo-state.json up to date.
// No git, no Postgres, no Tomcat: nothing outside the .demo folder is read or changed.
// Usage: node demo-semoss-env.mjs <lanes root> <command> [lane] [options]
import fs from "node:fs"
import path from "node:path"

import { DB_SETTINGS, dbSettingsFor } from "../lib/lanes/logic.ts"

const [root, command, ...rest] = process.argv.slice(2)
const task = command === "db-plan" ? "" : rest.shift() ?? ""
const die = (message) => {
  console.error(`ERROR: ${message}`)
  process.exit(1)
}
if (path.basename(path.dirname(root ?? "")) !== ".demo") die("The demo stand-in only runs inside a .demo folder.")
if (command !== "db-plan" && !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(task)) die("Task name must match ^[a-z0-9][a-z0-9_-]{0,31}$ (lowercase letters, digits, '-' or '_').")

// DEMO_FAST=1 (the seeding in demo.mjs) skips the waits.
const pause = (ms) => (process.env.DEMO_FAST === "1" ? null : new Promise((done) => setTimeout(done, ms)))
const say = async (line, ms = 700) => {
  console.log(line)
  await pause(ms)
}
const has = (flag) => rest.includes(flag)
const value = (flag, fallback) => (has(flag) ? rest[rest.indexOf(flag) + 1] : fallback)

const workspace = path.join(path.dirname(root), "workspace")
const mainWeb = path.join(workspace, "apache-tomcat/webapps/SemossWeb")
const dir = path.join(root, "envs", task)
const tomcat = path.join(dir, "tomcat")
const metaFile = path.join(dir, "env.json")
const stateFile = path.join(root, "demo-state.json")
const ports = (slot) => ({ http: 9090 + 100 * slot, https: 8443 + 100 * slot, debug: 8000 + 100 * slot, redis: 6379 + slot })

const readState = () => JSON.parse(fs.readFileSync(stateFile, "utf8"))
const changeState = (change) => {
  const state = readState()
  change(state)
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n")
}
const readMeta = () => {
  if (!fs.existsSync(metaFile)) die(`Unknown lane '${task}'. Run \`semoss-env status\` to list lanes.`)
  return JSON.parse(fs.readFileSync(metaFile, "utf8"))
}
const writeMeta = (meta) => {
  fs.mkdirSync(tomcat, { recursive: true })
  fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2) + "\n")
}
const freeSlot = (preferred) => {
  const taken = Object.values(readState().running).map((lane) => lane.port)
  return [preferred, 1, 2, 3].find((slot) => slot && !taken.includes(ports(slot).http)) ?? null
}

async function build(broken) {
  await say("[INFO] Scanning for projects...")
  await say("[INFO] Building semoss 4.2.2-SNAPSHOT", 1500)
  await say("[INFO] Compiling 5214 source files with javac [debug release 21] to target/classes", 2500)
  if (broken) {
    console.log("[ERROR] COMPILATION ERROR :")
    console.log("[ERROR] src/prerna/engine/impl/model/ModelRouter.java:[214,31] cannot find symbol")
    console.log("[INFO] BUILD FAILURE")
    console.log("subprocess.CalledProcessError: Command '[mvn, -q, package]' returned non-zero exit status 1.")
    process.exit(1)
  }
  await say("[INFO] Building war: target/Monolith.war", 1500)
  await say("[INFO] BUILD SUCCESS")
}

// The stand-in server "writes" the logs a lane's Tomcat and Redis do, so the page's log view has something to show.
// In `name`, DAY becomes the date; in a line, TIME becomes the time.
function log(name, ...lines) {
  const at = new Date(Number(process.env.DEMO_NOW) || Date.now()).toISOString()
  const file = path.join(dir, name.replace("DAY", at.slice(0, 10)))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, lines.map((line) => line.replace("TIME", at.slice(0, 19).replace("T", " ")) + "\n").join(""))
}

async function stop() {
  const running = readState().running[task]
  if (!running) return
  await say(`Stopping Tomcat PID 4242 (${tomcat})...`, 1500)
  changeState((state) => delete state.running[task])
  const stopping = `TIME INFO [main] org.apache.coyote.AbstractProtocol.stop Stopping ProtocolHandler ["http-nio-${running.port}"]`
  log("tomcat/logs/catalina.out", stopping, "TIME INFO [main] org.apache.catalina.core.StandardService.stopInternal Stopping service [Catalina]")
  log("tomcat/logs/catalina.DAY.log", stopping)
  console.log("Tomcat PID 4242 exited.")
}

async function start(meta) {
  if (!readState().running[task]) {
    const slot = freeSlot(meta.slot)
    if (!slot) die("All 3 side slots (1, 2, 3) are currently running. Park a lane with `semoss-env down <task>` first.")
    if (slot !== meta.slot) {
      console.log(`Rebinding lane '${task}' from slot ${meta.slot} -> slot ${slot} (preserving lane-local config edits)...`)
      meta.slot = slot
      writeMeta(meta)
    }
    await say(`Tomcat is stopped; starting it (${tomcat}).`)
    changeState((state) => (state.running[task] = { ready: false, port: ports(slot).http }))
    await say(`Starting Tomcat and debugger 127.0.0.1:${ports(slot).debug} (base: ${tomcat})...`, 3000)
    await say("Waiting for Monolith startup...", 3000)
    changeState((state) => (state.running[task].ready = true))
    const started = [
      "TIME INFO [main] org.apache.catalina.startup.VersionLoggerListener.log Server version name:   Apache Tomcat/11.0.24",
      `TIME INFO [main] org.apache.coyote.AbstractProtocol.start Starting ProtocolHandler ["http-nio-${ports(slot).http}"]`,
      "TIME INFO [main] org.apache.catalina.startup.Catalina.start Server startup in [8421] milliseconds",
    ]
    const loaded = [`[INFO ] TIME p.u.DIHelper:214 [user=] Loaded RDF_Map.prop from ${path.join(dir, "runtime")}`, "[INFO ] TIME p.e.i.SmssUtilities:96 [user=] Loaded 18 engines"]
    log("tomcat/logs/catalina.out", ...started.slice(0, 2), ...loaded, started[2])
    log("tomcat/logs/catalina.DAY.log", ...started)
    log("tomcat/logs/semossLog.log", ...loaded)
    log("tomcat/logs/localhost_access_log.DAY.txt", '127.0.0.1 - - [TIME] "GET /Monolith/health/ready HTTP/1.1" 200 61')
    if (meta.redis) log("runtime/redis/redis.log", "4243:M TIME * Ready to accept connections tcp")
    console.log("Tomcat start complete. PID 4242; Monolith READY; /api/config HTTP 200.")
  }
  const { http, https, debug, redis } = ports(meta.slot)
  console.log("")
  console.log(`Lane '${task}' (Slot ${meta.slot}) is READY:`)
  console.log(`  Client:        http://${task}.localhost:${http}/SemossWeb/packages/client/dist/`)
  console.log(`  Playground:    http://${task}.localhost:${http}/SemossWeb/packages/playground/dist/`)
  console.log(`  Collaboration: https://demo-host.local:${https}/SemossWeb/packages/collaboration/dist/#/login`)
  console.log(`  Stamp:         http://localhost:${http}/Monolith/env-stamp.json`)
  console.log(`  JDWP Debug:    127.0.0.1:${debug}`)
  console.log(`  Postgres DB:   ${meta.postgresDb} (${meta.dbMode})  |  Redis: ${meta.redis ? redis : "off"}`)
}

const fullLane = () => {
  const meta = readMeta()
  if (meta.mode !== "full") die(`Lane '${task}' is ui-only. Run \`semoss-env ui ${task}\` instead.`)
  if (!meta.provisioned) die(`Lane '${task}' did not finish provisioning. Remove it with \`semoss-env rm ${task}\` and recreate.`)
  return meta
}

function applyConfig(meta) {
  const { mainConfig = { redis: true, withScheduler: true } } = readState()
  meta.redisMode ??= meta.redis === false ? "off" : "inherit"
  meta.schedulerMode ??= meta.withScheduler ? "on" : "inherit"
  meta.redis = meta.redisMode === "inherit" ? mainConfig.redis : meta.redisMode === "on"
  meta.withScheduler = meta.schedulerMode === "inherit" ? mainConfig.withScheduler : meta.schedulerMode === "on"
  console.log(`Redis ${meta.redis ? "on" : "off"}, scheduler ${meta.withScheduler ? "on" : "off"}.`)
}

// Representative engine settings and Postgres sizes in MB. H2 files have no size estimate.
const databases = [
  ["security", "pg", "fresh_copy", 16],
  ["modellogs", "pg", "no_chats", 75],
  ["auditlogs", "pg", "empty", 31],
  ["themes", "h2", "fresh_copy"],
  ["collaboration", "pg", "snapshot_copy", 24],
  ["scheduler", "h2", "empty"],
]

function dbReport(stored) {
  const errors = []
  const warnings = []
  const overrides = Object.fromEntries(value("--db-plan", "").split(/[,\s]+/).filter(Boolean).map((entry) => entry.split(":")))
  const plan = { ...stored, ...overrides }
  const rows = databases.map(([database, kind, fallback, mb]) => {
    const setting = plan[database] ?? fallback
    if (!dbSettingsFor({ database, kind }).includes(setting)) errors.push(`${database} does not support ${setting}.`)
    else if (setting === "shared") warnings.push(`Changes to ${database} in this lane write to main.`)
    else if (database === "scheduler" && setting !== "empty") warnings.push("Copied jobs can run again at startup and contact external services.")
    else if (database === "security" && setting === "empty") warnings.push("Create an admin in this lane to log in.")
    else if (database === "modellogs" && ["snapshot_copy", "fresh_copy"].includes(setting) && !has("--with-rooms")) warnings.push("Chat rows are copied without room folders.")
    const copyBytes = kind === "h2" ? null : ["empty", "shared"].includes(setting) ? 0 : (setting === "no_chats" ? 8 : mb) * 1e6
    return { database, kind, setting, engines: 1, copyBytes }
  })
  const defaults = databases.map(([database, , setting]) => `${database}:${setting}`).join(" ")
  return { rows, warnings, errors, settings: DB_SETTINGS, default: defaults }
}

function databaseSettings(stored) {
  const { rows, errors, warnings } = dbReport(stored)
  if (errors.length) die(errors.join(" "))
  for (const warning of warnings) console.log(`WARNING: ${warning}`)
  const dbPlan = Object.fromEntries(rows.map(({ database, setting }) => [database, setting]))
  return { dbPlan, dbMode: Object.values(dbPlan).includes("shared") ? "mixed" : "isolated" }
}

const commands = {
  "db-plan": () => console.log(JSON.stringify(dbReport())),

  async new() {
    if (fs.existsSync(dir)) die(`Lane '${task}' already exists at ${dir}`)
    const full = value("--mode", "full") === "full"
    const checkout = value("--checkout", "worktree")
    if (checkout !== "worktree" && checkout !== "clone") die("Unknown checkout type.")
    const from = value("--from", "origin/dev")
    const asked = value("--repos", "").split(",").filter(Boolean)
    const pr = value("--pr", "")
    const branch = value("--branch", `lane/${task}`)
    if (value("--db", "isolated") !== "isolated") die("The security database cannot be shared with main.")
    if (has("--with-scheduler") && has("--no-scheduler")) die("Conflicting scheduler settings.")
    const db = full ? databaseSettings() : { dbPlan: null, dbMode: "isolated" }
    if (has("--fetch")) await say("Fetching origin in Semoss...", 1200)
    if (!readState().refs.includes(from)) die(`Git ref '${from}' not found in Monolith.`)
    if (pr && asked.length !== 1) die("--pr needs exactly one repo in --repos (the repo the pull request is in), e.g. --repos monolith --pr 123.")
    const sharedBranch = checkout === "worktree" && asked.length > 0 && !pr
    if (sharedBranch && readState().refs.includes(branch)) die(`Branch '${branch}' already exists in Semoss. Choose a different branch name or use a full clone.`)
    const slot = full ? freeSlot() : null
    if (full && !slot) die("No free side slot available (1..3). Park a running lane with `semoss-env down <task>` first.")

    const repos = {}
    const git = {}
    for (const [key, name] of [["semoss", "Semoss"], ["monolith", "Monolith"], ["web", "SemossWeb"]]) {
      const folder = path.join(dir, "src", name)
      if (asked.includes(key) && pr) {
        await say(`Creating detached ${name} ${checkout} at pull request #${pr} head (${folder})...`)
        repos[name] = { path: folder, managed: true, branchCreated: null, pr: Number(pr) }
        git[folder] = { branch: "detached@c4ed3dc", dirty: false }
      } else if (asked.includes(key)) {
        await say(`Creating ${name} ${checkout} (${branch}) at ${folder} from ${from}...`)
        repos[name] = { path: folder, managed: true, branchCreated: branch }
        git[folder] = { branch, dirty: false }
      } else if (full && key !== "web") {
        await say(`Creating detached ${name} build ${checkout} at ${folder} from ${from} (keeps primary Eclipse checkout untouched)...`)
        repos[name] = { path: folder, managed: true, branchCreated: null }
        git[folder] = { branch: "detached@4f2a91c", dirty: false }
      } else {
        repos[name] = { path: key === "web" ? mainWeb : path.join(workspace, name), managed: false, branchCreated: null }
      }
      if (repos[name].managed) fs.mkdirSync(folder, { recursive: true })
    }
    const meta = {
      task,
      mode: full ? "full" : "ui-only",
      checkout,
      provisioned: false,
      slot,
      ...db,
      dbOwned: false,
      postgresDb: full ? `semoss_${task.replace(/-/g, "_")}` : "postgres",
      redisMode: value("--redis", "inherit"),
      schedulerMode: has("--no-scheduler") ? "off" : has("--with-scheduler") ? "on" : "inherit",
      useStagedOverlay: false,
      createdAt: new Date(Number(process.env.DEMO_NOW) || Date.now()).toISOString(),
      repos,
      deployedBuild: {},
    }
    if (full) applyConfig(meta)
    writeMeta(meta)
    changeState((state) => {
      Object.assign(state.git, git)
      if (sharedBranch) state.refs.push(branch)
    })

    if (!full) {
      meta.provisioned = true
      writeMeta(meta)
      console.log(`UI-only lane '${task}' created at ${repos.SemossWeb.path}.`)
      console.log(`Start Vite with: semoss-env ui ${task} --package collaboration --backend 0`)
      return
    }
    await say(`APFS-cloned runtime home in 1.9s (path rewrite: 0.4s, 18 config files; rooms=${has("--with-rooms") ? "copied" : "empty"}).`, 1200)
    await say(`Preparing Postgres DB '${meta.postgresDb}' from the database plan...`, 1800)
    await say(`Postgres DB '${meta.postgresDb}' ready in 2.3s.`)
    meta.dbOwned = true
    writeMeta(meta)
    await build(from === "origin/broken-build")
    fs.mkdirSync(path.join(tomcat, "conf/Catalina/localhost"), { recursive: true })
    fs.writeFileSync(path.join(tomcat, "conf/Catalina/localhost/SemossWeb.xml"), `<Context docBase="${mainWeb}"\n         path="/SemossWeb"\n         reloadable="false"/>\n`)
    meta.provisioned = true
    writeMeta(meta)
    console.log(`Lane '${task}' provisioned. Start it with: semoss-env up ${task}`)
  },

  up: async () => start(fullLane()),

  async down() {
    const meta = readMeta()
    if (meta.mode !== "full") return console.log(`Lane '${task}' is ui-only (no backend processes to stop).`)
    await stop()
    console.log(`Lane '${task}' parked (checkouts, runtime files, and Postgres DB '${meta.postgresDb}' preserved).`)
  },

  async reload() {
    const meta = fullLane()
    if (has("--full")) {
      await say("Full clean WAR rebuild (--full). Running lane stays up during build.")
      await build(false)
    } else {
      await say("Staging changed classes as a fast overlay (lane stays up while compiling)...", 2500)
    }
    await stop()
    await start(meta)
  },

  async "ui-build"() {
    const meta = readMeta()
    const web = meta.repos.SemossWeb.path
    if (web === mainWeb) die(`Lane '${task}' has no SemossWeb checkout of its own (it uses the primary checkout); refusing to build there. Create the lane with \`--repos web\` to build its UI.`)
    const only = value("--package", "")
    await say(`Installing frontend dependencies in ${web}...`, 1200)
    await say(`Building ${only ? `@semoss/${only} and the libraries it uses` : "every SemossWeb package"}...`)
    for (const pkg of only ? [only] : ["client", "collaboration", "playground"]) {
      await say(`@semoss/${pkg}:build: vite build --configLoader runner --mode production`, 1800)
      fs.mkdirSync(path.join(web, "packages", pkg, "dist"), { recursive: true })
      fs.writeFileSync(path.join(web, "packages", pkg, "dist/index.html"), "")
    }
    console.log("UI built in 41.7s.")
    const context = path.join(tomcat, "conf/Catalina/localhost/SemossWeb.xml")
    if (meta.mode !== "full" || !fs.existsSync(context)) return
    const running = Boolean(readState().running[task])
    if (!fs.readFileSync(context, "utf8").includes(`docBase="${web}"`)) {
      if (running) {
        console.log(`First UI build in lane '${task}': restarting its Tomcat so it serves this build instead of the primary one...`)
        await stop()
      }
      fs.writeFileSync(context, `<Context docBase="${web}"\n         path="/SemossWeb"\n         reloadable="false"/>\n`)
    }
    const missing = ["client", "collaboration", "playground"].filter((pkg) => !fs.existsSync(path.join(web, "packages", pkg, "dist/index.html")))
    if (missing.length) console.log(`Note: not built in this lane, so not served by it: ${missing.join(", ")}. \`semoss-env ui-build ${task}\` builds everything.`)
    if (running) await start(meta)
    else console.log(`Lane '${task}' is not running; it serves this build once it starts (\`semoss-env up ${task}\`).`)
  },

  async "sync-config"() {
    const meta = fullLane()
    if (!has("--dry-run") && readState().running[task]) die(`Stop '${task}' before syncing config.`)
    if (!meta.dbOwned) die("Config sync requires an isolated database.")
    if (["security", "scheduler"].some((name) => meta.dbPlan?.[name] === "shared")) die("The lane cannot share security or scheduler data with main.")
    if (!meta.schedulerMode && !meta.withScheduler && meta.dbPlan?.scheduler === "snapshot_copy") meta.legacySchedulerSnapshot = true
    if (has("--scheduler")) meta.schedulerMode = value("--scheduler")
    if (has("--redis")) meta.redisMode = value("--redis")
    applyConfig(meta)
    if (has("--dry-run")) return console.log("Dry run complete. No files changed.")
    await say("Backing up managed configuration and refreshing it from main...")
    writeMeta(meta)
    console.log(`Lane '${task}' config synced. The lane stays stopped.`)
  },

  async "reset-data"() {
    const meta = readMeta()
    if (meta.mode !== "full") die(`Lane '${task}' is ui-only and has no runtime data.`)
    if (!meta.dbOwned) die("Data reset requires a lane with its own database.")
    if (meta.legacySchedulerSnapshot || (!meta.schedulerMode && !meta.withScheduler && meta.dbPlan?.scheduler === "snapshot_copy")) {
      delete meta.dbPlan.scheduler
      delete meta.legacySchedulerSnapshot
    }
    Object.assign(meta, databaseSettings(meta.dbPlan))
    await stop()
    await say(`APFS-cloned runtime home in 1.7s (path rewrite: 0.4s, 18 config files; rooms=${has("--with-rooms") ? "copied" : "empty"}).`, 1200)
    if (meta.dbOwned) {
      await say(`Preparing Postgres DB '${meta.postgresDb}' from the database plan...`, 1800)
      await say(`Postgres DB '${meta.postgresDb}' ready in 2.1s.`)
    }
    applyConfig(meta)
    writeMeta(meta)
    console.log(`Lane '${task}' data reset complete.`)
  },

  async rm() {
    const meta = readMeta()
    const managed = Object.entries(meta.repos).filter(([, repo]) => repo.managed)
    const dirty = managed.filter(([, repo]) => readState().git[repo.path]?.dirty).map(([name, repo]) => `${name} (${repo.path})`)
    if (dirty.length && !has("--force"))
      die(`Refusing to remove lane with uncommitted/untracked changes in managed checkouts:\n  - ${dirty.join("\n  - ")}\nSave your work elsewhere or re-run with \`--force\`.`)
    if (!has("--yes")) die("The stand-in cannot ask questions; pass --yes.")
    await stop()
    if (meta.dbOwned) await say(`Dropped Postgres DB '${meta.postgresDb}'.`, 900)
    changeState((state) => {
      for (const [, repo] of managed) {
        delete state.git[repo.path]
        if (meta.checkout !== "clone") state.refs = state.refs.filter((ref) => ref !== repo.branchCreated)
      }
    })
    fs.rmSync(dir, { recursive: true, force: true })
    console.log(`Removed lane '${task}'.`)
  },
}

if (!commands[command]) die(`The demo stand-in does not know '${command}'.`)
await commands[command]()
