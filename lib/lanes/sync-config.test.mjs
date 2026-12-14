import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

const tool = path.resolve(import.meta.dirname, "../../kit/bin/semoss-env")
const read = (file) => fs.readFileSync(file, "utf8")
function put(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

function contents(dir) {
  const files = {}
  for (const name of fs.readdirSync(dir, { recursive: true })) {
    const file = path.join(dir, name)
    const stat = fs.lstatSync(file)
    if (stat.isFile()) files[name] = read(file)
    if (stat.isSymbolicLink()) files[name] = fs.readlinkSync(file)
  }
  return files
}

// A parked lane made by the old kit. All three sources disagree with the lane.
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lanes-sync-")))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const ws = path.join(root, "ws")
  const main = path.join(ws, "Semoss")
  const live = path.join(ws, "live config")
  const base = path.join(root, "runtime-base")
  const lane = path.join(root, "envs/my-test")
  const runtime = path.join(lane, "runtime")
  const meta = {
    task: "my-test",
    mode: "full",
    provisioned: true,
    slot: 2,
    dbMode: "isolated",
    dbOwned: true,
    postgresDb: "semoss_my_test",
    dbPlan: { security: "fresh_copy", scheduler: "snapshot_copy", collaboration: "snapshot_copy" },
    withScheduler: false,
    redis: true,
    repos: {},
    deployedBuild: { warSha256: "original build" },
  }
  for (const repo of ["Semoss", "Monolith", "SemossWeb"]) {
    meta.repos[repo] = { managed: true, path: `${lane}/src/${repo}` }
    put(`${meta.repos[repo].path}/edited`, "uncommitted work")
  }
  put(`${lane}/env.json`, JSON.stringify(meta))
  put(`${root}/lanes.env`, `WS=${ws}\nRUNTIME_CONFIG_DIR=${live}\nSSO_HOST=sso.test\nPG_BIN=${root}/unused\n`)
  put(`${ws}/apache-tomcat-11.0.24/conf/web.xml`, "<web-app/>")
  put(`${ws}/apache-tomcat-11.0.24/conf/server.xml`, `<Server port="8005"><Service name="Catalina">
    <Connector port="9090" redirectPort="8443"/><Connector port="8443"/>
    <Engine name="Catalina"><Host name="localhost" autoDeploy="true">
      <Context path="/Monolith" docBase="main"/>
    </Host></Engine>
  </Service></Server>`)
  put(`${lane}/tomcat/conf/web.xml`, "old web.xml")
  put(`${lane}/tomcat/conf/server.xml`, "old server.xml")
  put(`${live}/RDF_Map.prop`, `BaseFolder ${main}
SOCIAL ${live}/social.properties
SCHEDULER_ENDPOINT http://localhost:9090/Monolith/api/schedule
REDIS_ENABLED=true
REDIS_HOST=main.test
REDIS_PORT=6379
REDIS_PASSWORD=private-fixture-value
REDIS_CLUSTER_ENABLED=true
REDIS_SENTINEL_ENABLED=true
FEATURE_ENABLED=true
`)
  put(`${live}/social.properties`, "redirect=https://sso.test:8443/Monolith/login\nclient_secret=private-fixture-value\n")
  for (const dir of [base, main]) {
    put(`${dir}/RDF_Map.prop`, "SCHEDULER_FORCE_DISABLE true\nFEATURE_ENABLED=false\n")
    put(`${dir}/social.properties`, "redirect=obsolete\n")
  }
  const security = "CONNECTION_URL\tjdbc:postgresql://localhost:5432/postgres?currentSchema=security\nDATABASE\tpostgres\n"
  const h2 = "CONNECTION_URL\tjdbc:h2:nio:@BaseFolder@/db/@ENGINE@/database\n"
  for (const dir of [base, main, runtime]) {
    const current = dir === main
    put(`${dir}/quartz.properties`, `org.quartz.threadPool.threadCount=${current ? 8 : 1}\n`)
    put(`${dir}/config.properties`, `setting=${current ? "live" : "old"}\n`)
    put(`${dir}/log4j2.xml`, `<Configuration status="${current ? "WARN" : "ERROR"}"/>`)
    put(`${dir}/db/security.smss`, dir === runtime ? security.replaceAll(/\bpostgres\b/g, meta.postgresDb) : security)
    put(`${dir}/db/scheduler.smss`, h2)
    put(`${dir}/db/Collaboration.smss`, h2 + (current ? "POOL_MIN_SIZE 4\nPOOL_MAX_SIZE 60\n" : "POOL_MIN_SIZE 2\nPOOL_MAX_SIZE 12\n"))
  }
  put(`${runtime}/RDF_Map.prop`, "SCHEDULER_FORCE_DISABLE true\nLANE_EDIT keep-in-backup\n")
  put(`${runtime}/social.properties`, "redirect=previous\n")
  const retained = [
    "runtime/db/scheduler/database.mv.db",
    "runtime/db/Collaboration/database.mv.db",
    "runtime/db/LocalOnly.smss",
    "runtime/project/app/edited.json",
    "runtime/redis/dump.rdb",
    "runtime/py/local.py",
    "runtime/js/local.js",
    "tomcat/releases/current/app.jar",
  ]
  for (const file of retained) put(`${lane}/${file}`, "lane data")
  const env = { PATH: process.env.PATH, HOME: root, LANES_ROOT: root }
  const run = (...args) => {
    const result = spawnSync("python3", [tool, ...args], { cwd: root, encoding: "utf8", env })
    assert.doesNotMatch(result.stdout + result.stderr, /private-fixture-value|keep-in-backup|Traceback/)
    return result
  }
  const sync = (...args) => run("sync-config", meta.task, ...args)
  return { root, ws, main, live, base, lane, runtime, meta, retained, sync, run }
}

test("sync-config previews changes without writing and updates a legacy lane without replacing its work or data", (t) => {
  const { ws, main, base, lane, runtime, meta, retained, sync } = fixture(t)
  const before = contents(lane)
  const sources = contents(ws)
  const snapshot = contents(base)
  const preview = sync("--dry-run")
  assert.equal(preview.status, 0, preview.stderr)
  assert.match(preview.stdout, /RDF_Map\.prop/)
  assert.match(preview.stdout, /SCHEDULER_FORCE_DISABLE/)
  assert.deepEqual(contents(lane), before)
  assert.ok(!fs.existsSync(`${lane}/config-backups`))

  const applied = sync()
  assert.equal(applied.status, 0, applied.stderr)
  assert.match(applied.stdout, /existing jobs may run/i)
  const updated = JSON.parse(read(`${lane}/env.json`))
  assert.equal(updated.withScheduler, true)
  assert.equal(updated.redis, true)
  for (const key of ["dbPlan", "dbOwned", "postgresDb", "slot", "repos", "deployedBuild"]) assert.deepEqual(updated[key], meta[key])

  const rdf = read(`${runtime}/RDF_Map.prop`)
  assert.doesNotMatch(rdf, /^SCHEDULER_FORCE_DISABLE[\s=:]+true/im)
  assert.match(rdf, /FEATURE_ENABLED=true/)
  assert.ok(rdf.includes(`${runtime}/social.properties`))
  assert.match(rdf, /http:\/\/localhost:9290\/Monolith\/api\/schedule/)
  assert.match(rdf, /^LOW_PORT[\s=:]+16400$/m)
  assert.match(rdf, /^HIGH_PORT[\s=:]+16599$/m)
  assert.match(rdf, /^REDIS_HOST[\s=:]+(?:localhost|127\.0\.0\.1)$/m)
  assert.match(rdf, /^REDIS_PORT[\s=:]+6381$/m)
  assert.doesNotMatch(rdf, /private-fixture-value|REDIS_(CLUSTER|SENTINEL)_ENABLED=true/)
  assert.match(read(`${runtime}/social.properties`), /https:\/\/sso\.test:8643\/Monolith\/login/)
  assert.match(read(`${runtime}/social.properties`), /private-fixture-value/)
  for (const file of ["quartz.properties", "config.properties", "log4j2.xml", "db/Collaboration.smss"]) {
    assert.equal(read(`${runtime}/${file}`), read(`${main}/${file}`))
  }
  const db = read(`${runtime}/db/security.smss`)
  assert.match(db, /localhost:5432\/semoss_my_test\?currentSchema=security/)
  assert.match(db, /^DATABASE\s+semoss_my_test$/m)
  const server = read(`${lane}/tomcat/conf/server.xml`)
  for (const port of [9290, 8643, 8206]) assert.ok(server.includes(`port="${port}"`))
  assert.doesNotMatch(server, /9090|8443|docBase="main"/)
  assert.equal(read(`${lane}/tomcat/conf/web.xml`), "<web-app/>")
  const backups = contents(`${lane}/config-backups`)
  assert.ok(Object.values(backups).includes(before["runtime/RDF_Map.prop"]))
  const again = sync()
  assert.equal(again.status, 0, again.stderr)
  assert.deepEqual(contents(`${lane}/config-backups`), backups)
  assert.equal(read(`${runtime}/RDF_Map.prop`), rdf)
  for (const file of retained) assert.equal(read(`${lane}/${file}`), before[file])
  for (const repo of Object.values(meta.repos)) assert.equal(read(`${repo.path}/edited`), "uncommitted work")
  assert.deepEqual(contents(ws), sources)
  assert.deepEqual(contents(base), snapshot)
})

test("sync-config follows main's actual scheduler and Redis choices on subsequent runs", (t) => {
  const { lane, runtime, live, sync } = fixture(t)
  const first = sync()
  assert.equal(first.status, 0, first.stderr)
  const main = `${live}/RDF_Map.prop`
  put(main, read(main).replace("REDIS_ENABLED=true", "REDIS_ENABLED=false") + "SCHEDULER_FORCE_DISABLE=true\n")
  const second = sync()
  assert.equal(second.status, 0, second.stderr)
  const updated = JSON.parse(read(`${lane}/env.json`))
  assert.equal(updated.withScheduler, false)
  assert.equal(updated.redis, false)
  const rdf = read(`${runtime}/RDF_Map.prop`)
  assert.match(rdf, /^SCHEDULER_FORCE_DISABLE[\s=:]+true$/m)
  assert.match(rdf, /^REDIS_ENABLED[\s=:]+false$/m)
})

test("sync-config saves opt-outs and can return to inheriting both services", (t) => {
  const { lane, runtime, sync } = fixture(t)
  for (const args of [["--scheduler", "off", "--redis", "off"], []]) {
    const disabled = sync(...args)
    assert.equal(disabled.status, 0, disabled.stderr)
    const rdf = read(`${runtime}/RDF_Map.prop`)
    assert.match(rdf, /^SCHEDULER_FORCE_DISABLE[\s=:]+true$/m)
    assert.match(rdf, /^REDIS_ENABLED[\s=:]+false$/m)
  }
  const restored = sync("--scheduler", "inherit", "--redis", "inherit")
  assert.equal(restored.status, 0, restored.stderr)
  const meta = JSON.parse(read(`${lane}/env.json`))
  assert.equal(meta.schedulerMode, "inherit")
  assert.equal(meta.withScheduler, true)
  assert.equal(meta.redis, true)
  assert.doesNotMatch(read(`${runtime}/RDF_Map.prop`), /^SCHEDULER_FORCE_DISABLE[\s=:]+true/im)
})

test("sync-config refuses changes to the Postgres schema or H2 database file before writing any settings", (t) => {
  const { lane, main, sync } = fixture(t)
  const before = contents(lane)
  for (const [engine, old, replacement] of [
    ["security", "currentSchema=security", "currentSchema=elsewhere"],
    ["scheduler", "/database", "/other"],
  ]) {
    const file = `${main}/db/${engine}.smss`
    const original = read(file)
    put(file, original.replace(old, replacement))
    const result = sync()
    assert.equal(result.status, 1, result.stderr)
    assert.match(result.stderr, /database target changed/i)
    assert.deepEqual(contents(lane), before)
    put(file, original)
  }
})

test("sync-config refuses incomplete and UI-only lanes and missing live inputs without a partial refresh", (t) => {
  const { lane, live, meta, sync } = fixture(t)
  const refuse = () => {
    const before = contents(lane)
    const result = sync()
    assert.equal(result.status, 1, result.stderr)
    assert.deepEqual(contents(lane), before)
  }
  for (const changes of [{ provisioned: false }, { mode: "ui-only" }, { slot: 0 }, { dbOwned: false }, { dbPlan: { security: "shared" } }]) {
    put(`${lane}/env.json`, JSON.stringify({ ...meta, ...changes }))
    refuse()
  }
  put(`${lane}/env.json`, JSON.stringify(meta))
  for (const file of ["RDF_Map.prop", "social.properties"]) {
    const text = read(`${live}/${file}`)
    fs.unlinkSync(`${live}/${file}`)
    refuse()
    put(`${live}/${file}`, text)
  }
})

test("sync-config cannot follow a lane configuration symlink back into main", (t) => {
  const { lane, runtime, live, sync } = fixture(t)
  const source = `${live}/social.properties`
  const original = read(source)
  fs.unlinkSync(`${runtime}/social.properties`)
  fs.symlinkSync(source, `${runtime}/social.properties`)
  const before = contents(lane)
  const result = sync()
  assert.equal(result.status, 1, result.stderr)
  assert.equal(read(source), original)
  assert.deepEqual(contents(lane), before)
})

test("sync-config refuses a running lane", async (t) => {
  const { lane, sync } = fixture(t)
  // Give an idle process the same two markers the kit looks for in ps.
  const child = spawn(process.execPath, ["-e", "process.stdin.resume()", "--", "org.apache.catalina.startup.Bootstrap", `-Dcatalina.base=${lane}/tomcat`])
  t.after(() => child.kill())
  await once(child, "spawn")
  const before = contents(lane)
  const preview = sync("--dry-run")
  assert.equal(preview.status, 0, preview.stderr)
  const result = sync()
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, /running|stop|down|park/i)
  assert.deepEqual(contents(lane), before)
})

// Exercise the real provisioning path with attached disposable folders, no Maven or Postgres.
function provisioning(t) {
  const data = fixture(t)
  const { root, base, run } = data
  fs.appendFileSync(`${root}/lanes.env`, "LANE_DB_PLAN=*:snapshot_copy security:fresh_copy\n")
  for (const name of ["createdb", "psql", "pg_dump", "dropdb"]) {
    const file = `${root}/unused/${name}`
    put(file, "#!/bin/sh\nexit 0\n")
    fs.chmodSync(file, 0o700)
  }
  put(`${base}/db/scheduler/database.mv.db`, "copied jobs")
  put(`${base}/db/Collaboration/database.mv.db`, "copied data")
  put(`${base}/project/app/notes.txt`, "test data")
  const create = (task, ...flags) => {
    const code = `${root}/checkouts/${task}`
    for (const dir of ["Semoss/py", "Semoss/js", "Monolith"]) put(`${code}/${dir}/edited`, "my work")
    return run("new", task, "--no-build", "--semoss", `${code}/Semoss`, "--monolith", `${code}/Monolith`, ...flags)
  }
  return { ...data, create }
}

test("new and reset-data use live settings, local ports, current engine descriptors and the selected database plan", (t) => {
  const { root, main, live, base, create, run } = provisioning(t)
  for (const dir of [base, main]) {
    put(`${dir}/config/example.properties`, dir === main ? "current" : "snapshot")
    put(`${dir}/model/example.smss`, dir === main ? "MODEL current" : "MODEL snapshot")
    put(`${dir}/db/app.smss`, "CONNECTION_URL jdbc:postgresql://localhost:5432/postgres-dev\n")
  }
  put(`${base}/db/security.smss`, "CONNECTION_URL jdbc:postgresql://localhost:5432/postgres?currentSchema=obsolete\n")
  fs.appendFileSync(`${live}/RDF_Map.prop`, `NODE_ENV_DIR=/opt/node/custom\nPYTHONHOME ${main}/py/venv\n`)
  const created = create("fresh", "--slot", "3")
  assert.equal(created.status, 0, created.stderr)
  const lane = `${root}/envs/fresh`
  const runtime = `${lane}/runtime`
  const meta = () => JSON.parse(read(`${lane}/env.json`))
  const settings = () => read(`${runtime}/RDF_Map.prop`)
  assert.equal(meta().dbPlan.security, "fresh_copy")
  assert.equal(meta().dbPlan.scheduler, "empty")
  assert.equal(meta().withScheduler, true)
  assert.doesNotMatch(settings(), /SCHEDULER_FORCE_DISABLE/)
  assert.match(settings(), /localhost:9390\/Monolith/)
  assert.match(settings(), /NODE_ENV_DIR=\/opt\/node\/custom/)
  assert.ok(settings().includes(`PYTHONHOME ${main}/py/venv`))
  assert.match(settings(), /REDIS_PORT=6382/)
  assert.match(read(`${runtime}/social.properties`), /sso.test:8743/)
  assert.match(read(`${runtime}/db/security.smss`), /semoss_fresh\?currentSchema=security/)
  assert.match(read(`${runtime}/db/app.smss`), /postgres-dev/)
  assert.equal(read(`${runtime}/model/example.smss`), "MODEL current")
  assert.equal(read(`${runtime}/config/example.properties`), "current")
  assert.equal(read(`${runtime}/db/Collaboration/database.mv.db`), "copied data")
  assert.equal(read(`${base}/db/scheduler/database.mv.db`), "copied jobs")
  assert.ok(!fs.existsSync(`${runtime}/db/scheduler/database.mv.db`))
  assert.equal(read(`${runtime}/py/edited`), "my work")
  assert.ok(read(`${lane}/tomcat/conf/Catalina/localhost/Monolith.xml`).includes(`${lane}/tomcat/temp`))

  put(`${live}/RDF_Map.prop`, " SCHEDULER_FORCE_DISABLE: true\nREDIS_ENABLED false\nFEATURE_CURRENT true\n")
  const reset = run("reset-data", "fresh")
  assert.equal(reset.status, 0, reset.stderr)
  assert.equal(meta().withScheduler, false)
  assert.equal(meta().redis, false)
  assert.match(settings(), /FEATURE_CURRENT true/)
  assert.equal(read(`${runtime}/js/edited`), "my work")
})

test("explicit scheduling choices work in both directions and the old global sharing bypass is closed", (t) => {
  const { root, live, main, create } = provisioning(t)
  const disabled = create("paused", "--no-scheduler", "--redis", "off", "--db-plan", "scheduler:snapshot_copy")
  assert.equal(disabled.status, 0, disabled.stderr)
  assert.equal(read(`${root}/envs/paused/runtime/db/scheduler/database.mv.db`), "copied jobs")
  assert.match(read(`${root}/envs/paused/runtime/RDF_Map.prop`), /SCHEDULER_FORCE_DISABLE true/)
  put(`${live}/RDF_Map.prop`, "SCHEDULER_FORCE_DISABLE=true\n")
  const enabled = create("enabled", "--with-scheduler", "--redis", "on")
  assert.equal(enabled.status, 0, enabled.stderr)
  const rdf = read(`${root}/envs/enabled/runtime/RDF_Map.prop`)
  assert.match(rdf, /SCHEDULER_FORCE_DISABLE false/)
  assert.match(rdf, /REDIS_ENABLED=true/)
  assert.match(create("unsafe", "--db", "shared").stderr, /security/)
  assert.match(create("unsafe", "--db-plan", "security:shared").stderr, /security/)
  put(`${main}/db/scheduler.smss`, "CONNECTION_URL jdbc:h2:tcp://localhost/scheduler\n")
  assert.match(create("unsafe").stderr, /isolate/)
  assert.ok(!fs.existsSync(`${root}/envs/unsafe`))
})

test("sync preserves a legacy queue but a later data reset does not import old jobs by accident", (t) => {
  const { meta, sync, run, runtime, lane } = provisioning(t)
  const result = sync()
  assert.equal(result.status, 0, result.stderr)
  const jobs = `${runtime}/db/scheduler/database.mv.db`
  assert.equal(read(jobs), "lane data")
  const reset = run("reset-data", meta.task)
  assert.equal(reset.status, 0, reset.stderr)
  const after = JSON.parse(read(`${lane}/env.json`))
  assert.equal(after.dbPlan.scheduler, "empty")
  assert.equal(after.withScheduler, true)
  assert.ok(!fs.existsSync(jobs))
})

test("moving slots only rebinds the lane's current config, including scheduler callbacks and secondary Redis settings", (t) => {
  const { root, runtime, live, main, sync } = fixture(t)
  put(`${main}/config.properties`, "redis_port 6379\nredis_host main.test\nredis_password test-only\nredis_timeout 123\n")
  put(`${live}/RDF_Map.prop`, "SCHEDULER_ENDPOINT http://localhost:9090/custom\nSEMOSS_IS_CLUSTER_REDIS true\nREDIS_ENABLED false\n")
  fs.appendFileSync(`${live}/social.properties`, "app=http://localhost:9090/SemossWeb/\n")
  const result = sync()
  assert.equal(result.status, 0, result.stderr)
  assert.equal(JSON.parse(read(`${root}/envs/my-test/env.json`)).redis, true)
  fs.appendFileSync(`${runtime}/RDF_Map.prop`, "LOCAL_EDIT yes\n")
  put(`${live}/RDF_Map.prop`, "SCHEDULER_FORCE_DISABLE true\n")
  const move = spawnSync("python3", ["-B", "-c", [
    "import sys, runpy",
    "tool = runpy.run_path(sys.argv[1])",
    "tool['rebind_runtime_slot']('my-test', tool['load_meta']('my-test'), 2, 3)",
  ].join("\n"), tool], { encoding: "utf8", env: { PATH: process.env.PATH, HOME: root, LANES_ROOT: root } })
  assert.equal(move.status, 0, move.stderr)
  const rdf = read(`${runtime}/RDF_Map.prop`)
  assert.match(rdf, /LOCAL_EDIT yes/)
  assert.doesNotMatch(rdf, /SCHEDULER_FORCE_DISABLE/)
  assert.match(rdf, /localhost:9390\/custom/)
  assert.match(rdf, /REDIS_PORT=6382/)
  assert.match(rdf, /LOW_PORT 16600/)
  const other = read(`${runtime}/config.properties`)
  assert.match(other, /redis_port=6382/)
  assert.match(other, /redis_timeout 123/)
  assert.doesNotMatch(other, /test-only|main\.test/)
  const social = read(`${runtime}/social.properties`)
  assert.match(social, /my-test\.localhost:9390\/SemossWeb/)
  assert.match(social, /sso\.test:8743/)
})

test("an explicit folder wins, otherwise the deployed Monolith map and its SOCIAL path win over checkout templates", (t) => {
  const { root, ws, main, live, run, sync, runtime } = fixture(t)
  const server = `${ws}/apache-tomcat-11.0.24`
  const config = () => JSON.parse(run("config", "--json").stdout).values
  put(`${server}/webapps/Monolith/WEB-INF/web.xml`, `<web-app xmlns="https://jakarta.ee/xml/ns/jakartaee">
    <context-param><param-name>RDF-MAP</param-name><param-value>${ws}/service/current.prop</param-value></context-param>
  </web-app>`)
  put(`${ws}/service/current.prop`, `SOCIAL=${ws}/social/current.properties\nSCHEDULER_FORCE_DISABLE=false\n`)
  put(`${ws}/social/current.properties`, "redirect=http://localhost:9090/Monolith/\n")
  assert.equal(config().RUNTIME_MAP, `${live}/RDF_Map.prop`)
  fs.appendFileSync(`${root}/lanes.env`, "RUNTIME_CONFIG_DIR=\n")
  assert.equal(config().RUNTIME_MAP, `${ws}/service/current.prop`)
  assert.equal(config().RUNTIME_SOCIAL, `${ws}/social/current.properties`)
  const result = sync()
  assert.equal(result.status, 0, result.stderr)
  assert.match(read(`${runtime}/RDF_Map.prop`), /SCHEDULER_FORCE_DISABLE=false/)
  assert.match(read(`${runtime}/social.properties`), /my-test\.localhost:9290/)
  put(`${server}/conf/Catalina/localhost/Monolith.xml`, `<Context><Parameter name="RDF-MAP" value="${main}/RDF_Map.prop" override="false"/></Context>`)
  assert.equal(config().RUNTIME_MAP, `${main}/RDF_Map.prop`)
})
