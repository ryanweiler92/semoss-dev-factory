// Run with `pnpm test` (Node's own test runner; it loads logic.ts directly).
import assert from "node:assert/strict"
import test from "node:test"

import { agentInstructions, branchError, cliConstants, logStart, pickLogs, planJob, refError, taskError, tomcatRunning } from "./logic.ts"

const kit = { branchFlag: true }

test("lane names follow semoss-env's rules", () => {
  assert.equal(taskError("fix-login"), null)
  for (const bad of ["", "Fix", "-x", "a b", "main", "0", "x".repeat(33), "../x"]) assert.ok(taskError(bad), bad)
  assert.match(taskError("fix_login", ["fix-login"]), /Too close/)
  assert.match(taskError("fix-login", ["fix-login"]), /already exists/)
})

test("branch names and start points cannot smuggle in options or odd refs", () => {
  for (const ok of ["lane/fix-login", "fix/model-router", "v1.2_x"]) assert.equal(branchError(ok), null, ok)
  for (const bad of ["", "-x", "--force", "a..b", "a//b", "a/", "a.", "a.lock", "a b", "HEAD", "@{-1}", "a/.b", "a;rm"]) assert.ok(branchError(bad), bad)
  assert.equal(refError("origin/dev"), null)
  for (const bad of ["", "-x", "a..b", "a b", "$(x)"]) assert.ok(refError(bad), bad)
})

test("a create request becomes the exact semoss-env commands", () => {
  const input = { action: "new", task: "fix-login", mode: "full", repos: ["web", "semoss"], branch: "fix/login", from: "origin/dev", fetch: true, start: true }
  assert.deepEqual(planJob(input, kit).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "full", "--from", "origin/dev", "--repos", "semoss,web", "--branch", "fix/login", "--fetch", "--db", "isolated", "--redis", "on"] },
    { tool: "semoss-env", args: ["up", "fix-login"] },
  ])
  // the default name sends no --branch, so a copy of semoss-env without that option keeps working
  assert.ok(!planJob({ ...input, branch: "lane/fix-login" }, { branchFlag: false }).steps[0].args.includes("--branch"))
  assert.match(planJob(input, { branchFlag: false }).error, /cannot name branches/)
  assert.deepEqual(planJob({ ...input, mode: "ui-only", repos: ["web"], branch: "" }, kit).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "ui-only", "--from", "origin/dev", "--repos", "web", "--fetch"] },
  ])
  assert.deepEqual(planJob({ ...input, repos: [], sharedDb: true, redis: false, withScheduler: true, start: false }, kit).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "full", "--from", "origin/dev", "--fetch", "--db", "shared", "--redis", "off", "--with-scheduler"] },
  ])
})

test("bad requests are refused, never passed on", () => {
  const base = { action: "new", task: "x", mode: "full", repos: [], from: "origin/dev" }
  const bad = [
    null,
    {},
    { action: "status", task: "x" },
    { action: "up", task: "--help" },
    { ...base, task: "main" },
    { ...base, from: "--upload-pack=x" },
    { ...base, repos: ["semoss", "--force"] },
    { ...base, mode: "huge" },
    { ...base, mode: "ui-only", repos: ["semoss", "web"] },
    { ...base, repos: ["semoss"], branch: "-D" },
  ]
  for (const request of bad) assert.ok(planJob(request, kit).error, JSON.stringify(request))
  assert.deepEqual(planJob({ action: "rm", task: "x", force: true }, kit).steps[0].args, ["rm", "x", "--yes", "--force"])
  assert.deepEqual(planJob({ action: "rm", task: "x", force: "yes" }, kit).steps[0].args, ["rm", "x", "--yes"])
  assert.deepEqual(planJob({ action: "setup-template-db", task: "ignored" }, kit).steps, [{ tool: "make-template-db.sh", args: [] }])
})

test("a lane counts as running only when a Tomcat JVM has exactly its folder as catalina.base", () => {
  const ps = [
    "  501 /usr/bin/java -Dcatalina.base=/w/.lanes/envs/fix/tomcat -Dcatalina.home=/w/tomcat org.apache.catalina.startup.Bootstrap start",
    "  502 /usr/bin/java -Dcatalina.base=/w/tomcat org.apache.catalina.startup.Bootstrap start",
    "  503 vim -Dcatalina.base=/w/.lanes/envs/other/tomcat notes.txt",
  ].join("\n")
  assert.equal(tomcatRunning(ps, "/w/.lanes/envs/fix/tomcat"), true)
  assert.equal(tomcatRunning(ps, "/w/tomcat"), true)
  assert.equal(tomcatRunning(ps, "/w/.lanes/envs/fi/tomcat"), false)
  assert.equal(tomcatRunning(ps, "/w/.lanes/envs/fix"), false)
  assert.equal(tomcatRunning(ps, "/w/.lanes/envs/other/tomcat"), false)
})

test("only the newest log of each kind is listed, the main two first", () => {
  const folder = [
    "localhost_access_log.2026-12-08.txt",
    "semossLog.log",
    "catalina.2026-12-09.log",
    ".DS_Store",
    "catalina.out",
    "localhost_access_log.2026-12-09.txt",
    "catalina.2026-12-08.log",
    "redis.pid",
    "semossLog-2026-12-08-1.log.gz",
  ]
  assert.deepEqual(pickLogs(folder), [
    { name: "catalina.out", file: "catalina.out" },
    { name: "semossLog.log", file: "semossLog.log" },
    { name: "catalina.log", file: "catalina.2026-12-09.log" },
    { name: "localhost_access_log.txt", file: "localhost_access_log.2026-12-09.txt" },
  ])
})

test("a log is opened near its end, and a reader that is far behind goes there again", () => {
  const start = (from, size) => logStart(from, size, 100, 400)
  assert.deepEqual(start(null, 1000), { start: 900, skipped: true })
  assert.deepEqual(start(null, 50), { start: 0, skipped: false })
  assert.deepEqual(start(700, 1000), { start: 700, skipped: false })
  assert.deepEqual(start(1000, 1000), { start: 1000, skipped: false })
  assert.deepEqual(start(100, 1000), { start: 900, skipped: true }, "more than the limit behind")
  assert.deepEqual(start(5000, 30), { start: 0, skipped: false }, "the file was replaced by a new, shorter one")
  for (const odd of [-1, NaN]) assert.deepEqual(start(odd, 1000), { start: 900, skipped: true }, String(odd))
})

test("machine paths come out of semoss-env's header", () => {
  const header = [
    'WORKSPACE = Path("/w")',
    'LANES_ROOT = WORKSPACE / ".lanes"',
    'TOMCAT_HOME = WORKSPACE / "apache-tomcat-11.0.24"',
    'BASE_SEMOSSWEB = TOMCAT_HOME / "webapps" / "SemossWeb"',
    'MS_HOST = "HOST.local"',
    'VALID_TASK_RE = re.compile(r"^[a-z]$")',
    "    indented = 1",
  ]
  assert.deepEqual(cliConstants(header.join("\n")), {
    WORKSPACE: "/w",
    LANES_ROOT: "/w/.lanes",
    TOMCAT_HOME: "/w/apache-tomcat-11.0.24",
    BASE_SEMOSSWEB: "/w/apache-tomcat-11.0.24/webapps/SemossWeb",
    MS_HOST: "HOST.local",
  })
})

test("agent instructions name the lane's own folders and address", () => {
  const lane = {
    task: "fix",
    mode: "full",
    state: "ready",
    slot: 2,
    dir: "/w/.lanes/envs/fix",
    repos: [
      { name: "Semoss", path: "/w/.lanes/envs/fix/src/Semoss", role: "branch", branch: "fix/login", dirty: false },
      { name: "Monolith", path: "/w/.lanes/envs/fix/src/Monolith", role: "build-copy", branch: "detached@abc", dirty: false },
    ],
  }
  const text = agentInstructions(lane, "/w/.lanes/bin/semoss-env")
  assert.match(text, /Semoss: \/w\/\.lanes\/envs\/fix\/src\/Semoss \(branch fix\/login\)/)
  assert.match(text, /http:\/\/localhost:9290/)
  assert.match(text, /Monolith in this lane is a build-only copy/)
  assert.match(text, /\/w\/\.lanes\/bin\/semoss-env reload fix/)
  assert.doesNotMatch(agentInstructions({ ...lane, state: "stopped" }, "x"), /localhost:9290/)
})
