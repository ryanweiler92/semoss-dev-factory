// `pnpm demo`: runs the page against a throwaway lanes folder (.demo/) and a stand-in for semoss-env,
// so every button can be tried without touching a real lane, branch, database or server.
import { spawn, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const project = path.resolve(import.meta.dirname, "..")
const demo = path.join(project, ".demo")
const root = path.join(demo, "lanes")
const workspace = path.join(demo, "workspace")
const standIn = path.join(project, "scripts/demo-semoss-env.mjs")

const write = (file, text, mode) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, { mode })
}
const json = (file, value) => write(file, JSON.stringify(value, null, 2) + "\n")

fs.rmSync(demo, { recursive: true, force: true })
fs.mkdirSync(path.join(root, "runtime-base"), { recursive: true })
for (const pkg of ["client", "collaboration", "playground"]) write(path.join(workspace, `apache-tomcat/webapps/SemossWeb/packages/${pkg}/dist/index.html`), "")

// The page reads its machine paths from semoss-env's header and starts the file as a program, so the stand-in gets both.
write(
  path.join(root, "bin/semoss-env"),
  `#!/bin/sh
: <<'HEADER'
WORKSPACE = Path("${workspace}")
TOMCAT_HOME = WORKSPACE / "apache-tomcat"
BASE_SEMOSS = WORKSPACE / "Semoss"
BASE_MONOLITH = WORKSPACE / "Monolith"
BASE_SEMOSSWEB = TOMCAT_HOME / "webapps" / "SemossWeb"
MS_HOST = "demo-host.local"
    p_new.add_argument("--branch")
    p_new.add_argument("--checkout")
    p_new.add_argument("--pr")
    p_new.add_argument("--db-plan")
    p_new.add_argument("--no-scheduler")
    p_sync = sub.add_parser("sync-config")
    p_uib = sub.add_parser("ui-build")
HEADER
exec "${process.execPath}" "${standIn}" "${root}" "$@"
`,
  0o755
)
write(path.join(root, "scripts/make-runtime-base.sh"), `echo "Primary :9090 is up; stop it first." >&2\nexit 1\n`)
write(
  path.join(root, "scripts/make-template-db.sh"),
  `for step in "createdb _semoss_tpl_refresh_4242" "pg_dump postgres | psql _semoss_tpl_refresh_4242" "ALTER DATABASE"; do echo "$step"; sleep 2; done\necho "semoss_template ready"\n`
)
json(path.join(root, "demo-state.json"), {
  mainUp: true,
  mainConfig: { redis: true, withScheduler: true },
  running: {},
  git: {},
  refs: ["dev", "main", "feature/model-router", "origin/dev", "origin/main", "origin/release-4.2", "origin/broken-build"],
})

// Seed a few lanes by running the stand-in itself, and leave each one a finished job so the page has output to show.
let seeded = 0
function seed(lane, action, title, minutesAgo, commands) {
  const at = Date.now() - minutesAgo * 60_000
  let log = ""
  let exitCode = 0
  for (const args of commands) {
    const ran = spawnSync(path.join(root, "bin/semoss-env"), args, { encoding: "utf8", env: { ...process.env, DEMO_FAST: "1", DEMO_NOW: String(at) } })
    log += `$ semoss-env ${args.join(" ")}\n${ran.stdout}${ran.stderr}`
    exitCode = ran.status ?? 1
    if (exitCode !== 0) break
  }
  const id = `${at.toString(36)}-00000${++seeded}`
  const endedAt = new Date(at).toISOString()
  json(path.join(root, `ui-jobs/${id}.json`), { id, lane, action, title, startedAt: endedAt, cwd: root, steps: [] })
  write(path.join(root, `ui-jobs/${id}.log`), log)
  json(path.join(root, `ui-jobs/${id}.exit`), { exitCode, endedAt })
}
const create = (task, ...options) => ["new", task, "--mode", "full", "--from", "origin/dev", "--db", "isolated", ...options]
seed("collab-inbox", "new", "Create and start collab-inbox", 3 * 24 * 60, [create("collab-inbox", "--repos", "semoss,web", "--fetch"), ["up", "collab-inbox"]])
seed("router-fix", "down", "Stop router-fix", 26 * 60, [create("router-fix", "--repos", "semoss", "--branch", "fix/model-router-fallback", "--checkout", "clone"), ["up", "router-fix"], ["down", "router-fix"]])
seed("ui-polish", "new", "Create ui-polish", 5 * 60, [["new", "ui-polish", "--mode", "ui-only", "--from", "origin/dev", "--repos", "web"]])
seed("half-made", "new", "Create and start half-made", 40, [["new", "half-made", "--mode", "full", "--from", "origin/broken-build", "--repos", "semoss", "--db", "isolated"]])
const state = JSON.parse(fs.readFileSync(path.join(root, "demo-state.json"), "utf8"))
state.git[path.join(root, "envs/collab-inbox/src/Semoss")].dirty = true
json(path.join(root, "demo-state.json"), state)

if (process.argv.includes("--seed-only")) process.exit(0)
const next = path.join(project, "node_modules/next/dist/bin/next")
const server = spawn(process.execPath, [next, "dev", "-H", "127.0.0.1", "-p", process.env.PORT ?? "3210"], {
  cwd: project,
  stdio: "inherit",
  env: { ...process.env, LANES_ROOT: root, LANES_DEMO: "1" },
})
server.on("exit", (code) => process.exit(code ?? 0))
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal))

// Running lanes keep "logging", so the page's live log view has something to follow.
const chatter = [
  "[INFO ] TIME p.s.w.s.NameServer:2104 [user=demo] Running pixel: GetProjectList ( ) ;",
  "[INFO ] TIME p.s.r.PixelRunner:88 [user=demo] Finished pixel in 14 ms",
  "[INFO ] TIME p.c.CachingUtility:57 [user=demo] Insight cache hit for 4f2a91c",
  "[WARN ] TIME p.e.i.m.AbstractModelEngine:310 [user=demo] Model call took 4210 ms",
  "[ERROR] TIME p.s.r.AbstractReactor:412 [user=demo] Could not find the engine demo-engine\n\tat prerna.reactor.AbstractReactor.getEngine(AbstractReactor.java:412)\n\tat prerna.sablecc2.PixelRunner.run(PixelRunner.java:88)\n\tat prerna.web.services.NameServer.runPixel(NameServer.java:2104)",
]
let tick = 0
setInterval(() => {
  const at = new Date().toISOString()
  const line = chatter[tick++ % chatter.length].replace("TIME", at.slice(0, 19).replace("T", " ")) + "\n"
  try {
    for (const task of Object.keys(JSON.parse(fs.readFileSync(path.join(root, "demo-state.json"), "utf8")).running)) {
      const logs = path.join(root, "envs", task, "tomcat/logs")
      if (!fs.existsSync(logs)) continue
      fs.appendFileSync(path.join(logs, "catalina.out"), line)
      fs.appendFileSync(path.join(logs, "semossLog.log"), line)
      if (tick % 3 === 0)
        fs.appendFileSync(path.join(logs, `localhost_access_log.${at.slice(0, 10)}.txt`), `127.0.0.1 - - [${at.slice(11, 19)}] "POST /Monolith/api/engine/runPixel HTTP/1.1" 200 ${900 + tick}\n`)
    }
  } catch {} // the stand-in is rewriting the state file, or a lane is on its way out: the next tick tries again
}, 1500)
