// Run with `pnpm test` (Node's own test runner; it loads logic.ts directly).
import assert from "node:assert/strict"
import test from "node:test"

import { diffLines, reviewDraft, dbPlanArg, dbSettingsFor, agentInstructions, issueDraft, issueLinkOf, issuePrompt, parseIssueRef, reviewPrompt, branchError, cliConstants, logStart, pickLogs, planJob, refError, taskError, tomcatRunning } from "./logic.ts"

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
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "full", "--from", "origin/dev", "--repos", "semoss,web", "--branch", "fix/login", "--fetch", "--db", "isolated"] },
    { tool: "semoss-env", args: ["up", "fix-login"] },
  ])
  // the default name sends no --branch, so a copy of semoss-env without that option keeps working
  assert.ok(!planJob({ ...input, branch: "lane/fix-login" }, { branchFlag: false }).steps[0].args.includes("--branch"))
  assert.match(planJob(input, { branchFlag: false }).error, /cannot name branches/)
  assert.deepEqual(planJob({ ...input, mode: "ui-only", repos: ["web"], branch: "" }, kit).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "ui-only", "--from", "origin/dev", "--repos", "web", "--fetch"] },
  ])
  assert.deepEqual(planJob({ ...input, repos: [], redis: false, withScheduler: true, start: false }, kit).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "full", "--from", "origin/dev", "--fetch", "--db", "isolated", "--redis", "off", "--with-scheduler"] },
  ])
})

test("full lanes inherit Redis and scheduling unless explicitly overridden", () => {
  const current = { ...kit, syncConfigFlag: true }
  const input = { action: "new", task: "routines", mode: "full", repos: [], from: "origin/dev" }
  const args = (options) => planJob({ ...input, ...options }, current).steps[0].args
  assert.deepEqual(args({}), ["new", "routines", "--mode", "full", "--from", "origin/dev", "--db", "isolated"])
  assert.deepEqual(args({ noScheduler: false, withScheduler: false }), args({}))
  assert.deepEqual(args({ noScheduler: true, redis: false }), [...args({}), "--redis", "off", "--no-scheduler"])
  assert.deepEqual(args({ withScheduler: true, redis: true }), [...args({}), "--redis", "on", "--with-scheduler"])
  assert.match(planJob({ ...input, noScheduler: true, withScheduler: true }, current).error, /Conflicting/)
  assert.match(planJob({ ...input, noScheduler: true }, kit).error, /Update/)
})

test("config sync runs only one supported command without resetting data or starting the lane", () => {
  const current = { ...kit, syncConfigFlag: true }
  const input = { action: "sync-config", task: "routines", force: true, start: true }
  assert.deepEqual(planJob(input, current).steps, [{ tool: "semoss-env", args: ["sync-config", "routines"] }])
  assert.match(planJob(input, kit).error, /Update/)
  for (const task of ["main", "../main", "--help"]) assert.ok(planJob({ ...input, task }, current).error)
})

test("new lanes use worktrees by default and only send --checkout for a supported full clone", () => {
  const input = { action: "new", task: "fix-login", mode: "full", repos: ["semoss"], branch: "fix/login", from: "origin/dev" }
  const current = { ...kit, checkoutFlag: true }
  const clone = { ...input, checkout: "clone" }
  assert.deepEqual(planJob({ ...input, checkout: "worktree" }, kit), planJob(input, current))
  assert.deepEqual(planJob(clone, current).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "full", "--from", "origin/dev", "--checkout", "clone", "--repos", "semoss", "--branch", "fix/login", "--db", "isolated"] },
    { tool: "semoss-env", args: ["up", "fix-login"] },
  ])
  assert.match(planJob(clone, kit).error, /cannot create full clones/)
  for (const checkout of ["", "--force", "bogus", ["clone"], true, null]) assert.match(planJob({ ...input, checkout }, current).error, /Unknown checkout type/)

  const review = { ...clone, mode: "ui-only", repos: ["web"], branch: "", pr: { repo: "web", number: 4 } }
  assert.deepEqual(planJob(review, { ...current, prFlag: true }).steps, [
    { tool: "semoss-env", args: ["new", "fix-login", "--mode", "ui-only", "--from", "origin/dev", "--checkout", "clone", "--repos", "web", "--pr", "4"] },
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

test("a UI build is one command, for every package or one known app", () => {
  const ui = { branchFlag: true, uiBuildFlag: true }
  assert.deepEqual(planJob({ action: "ui-build", task: "x" }, ui).steps, [{ tool: "semoss-env", args: ["ui-build", "x"] }])
  assert.deepEqual(planJob({ action: "ui-build", task: "x", package: "collaboration" }, ui).steps, [{ tool: "semoss-env", args: ["ui-build", "x", "--package", "collaboration"] }])
  for (const bad of ["terminal", "--help", "", 5, ["client"]]) assert.ok(planJob({ action: "ui-build", task: "x", package: bad }, ui).error, JSON.stringify(bad))
  assert.match(planJob({ action: "ui-build", task: "x" }, kit).error, /cannot build the UI/)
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

test("agent instructions name the lane's own folders, and its address only while it is running", () => {
  const cli = "/w/.lanes/bin/semoss-env"
  const lane = {
    task: "fix",
    mode: "full",
    state: "ready",
    slot: 2,
    db: "semoss_fix",
    dbShared: false,
    scheduler: false,
    servesMainWeb: false,
    dir: "/w/.lanes/envs/fix",
    repos: [
      { name: "Semoss", path: "/w/.lanes/envs/fix/src/Semoss", role: "branch", branch: "fix/login", dirty: false },
      { name: "Monolith", path: "/w/.lanes/envs/fix/src/Monolith", role: "build-copy", branch: "detached@abc", dirty: false },
    ],
  }
  const text = agentInstructions(lane, cli)
  assert.match(text, /Git worktrees/)
  const cloned = agentInstructions({ ...lane, checkout: "clone" }, cli)
  assert.match(cloned, /independent Git clones/)
  assert.doesNotMatch(cloned, /worktree/i)
  assert.match(text, /^- Semoss: \/w\/\.lanes\/envs\/fix\/src\/Semoss \(branch fix\/login\)$/m)
  assert.match(text, /http:\/\/localhost:9290 /)
  assert.match(text, /Monolith in this lane is a build-only copy\. Do not edit it\./)
  assert.match(text, /\/w\/\.lanes\/bin\/semoss-env reload fix\)/)
  assert.match(text, /semoss_fix, this lane's own copy/)
  assert.doesNotMatch(text, /Monolith: /, "a build-only copy is not offered as a folder to edit")

  // the file is written again whenever this text changes, so a save or a running command must not change it
  const later = { ...lane, job: { status: "running" }, repos: lane.repos.map((repo) => ({ ...repo, dirty: true })) }
  assert.equal(agentInstructions(later, cli), text)
  assert.match(agentInstructions({ ...lane, slot: 3 }, cli), /http:\/\/localhost:9390 /, "a new port is a new text")
  // a stopped lane keeps its slot, and another lane may be running on that port by now
  for (const state of ["stopped", "starting", "unknown"]) assert.doesNotMatch(agentInstructions({ ...lane, state }, cli), /localhost:\d/, state)
  assert.match(agentInstructions({ ...lane, state: "stopped" }, cli), /^- Stopped\. Ask the user to start it/m)

  assert.match(agentInstructions({ ...lane, dbShared: true }, cli), /changes the main server's data/)
  assert.match(agentInstructions({ ...lane, sharedSchemas: ["themes"] }, cli), /shared schemas \(themes\)/)
  assert.match(agentInstructions({ ...lane, scheduler: true }, cli), /Scheduling is enabled.*external services/)
  assert.match(text, /Scheduled jobs are off/)
  assert.match(agentInstructions({ ...lane, servesMainWeb: true }, cli), /semoss-env ui fix --package collaboration/)
  const web = { name: "SemossWeb", path: "/w/.lanes/envs/fix/src/SemossWeb", role: "branch", branch: "lane/fix", dirty: false }
  // a lane that serves its own UI build needs that build again for UI edits to show; one without a SemossWeb folder is told nothing
  assert.match(agentInstructions({ ...lane, repos: [...lane.repos, web] }, cli), /only after its UI is built again.*semoss-env ui-build fix\)/)
  assert.match(agentInstructions({ ...lane, servesMainWeb: true }, cli), /semoss-env ui-build fix\)/)
  assert.doesNotMatch(text, /ui-build/)
  const main = (name) => ({ name, path: `/w/${name}`, role: "main", branch: "", dirty: false })
  const uiOnly = agentInstructions({ ...lane, mode: "ui-only", slot: null, repos: [main("Semoss"), main("Monolith"), web] }, cli)
  assert.match(uiOnly, /no server of its own/)
  assert.match(uiOnly, /^Semoss and Monolith are not in this lane\.$/m)
  assert.doesNotMatch(uiOnly, /localhost|tomcat|\/w\/Semoss/, "nothing about a server it does not have, and no path into a main checkout")
})

test("database choices become one --db-plan argument", () => {
  const input = { action: "new", task: "theme-work", mode: "full", repos: [], from: "origin/dev", dbPlan: { modellogs: "snapshot_copy", themes: "fresh_copy" } }
  assert.deepEqual(planJob(input, { branchFlag: true, dbPlanFlag: true }).steps[0].args.slice(-2), ["--db-plan", "modellogs:snapshot_copy,themes:fresh_copy"])
  assert.match(planJob(input, { branchFlag: true, dbPlanFlag: false }).error, /no per-database settings/)
  assert.match(planJob({ ...input, sharedDb: true }, { branchFlag: true, dbPlanFlag: true }).error, /security/)
  assert.equal(dbPlanArg({ themes: "shared" }), "themes:shared")
  for (const name of ["security", "scheduler"]) assert.match(dbPlanArg({ [name]: "shared" }).error, /cannot be shared/)
  assert.deepEqual(dbPlanArg({ "bad name": "empty" }), { error: 'Databases: "bad name" is not a database name.' })
  assert.deepEqual(dbPlanArg({ themes: "wat" }), { error: "Databases: unknown setting for themes." })
})

test("each database offers only the settings the tool allows", () => {
  assert.deepEqual(dbSettingsFor({ database: "themes", kind: "h2" }), ["snapshot_copy", "fresh_copy", "empty"])
  assert.ok(!dbSettingsFor({ database: "security", kind: "pg" }).includes("shared"))
  assert.ok(!dbSettingsFor({ database: "scheduler", kind: "pg" }).includes("shared"))
  assert.ok(dbSettingsFor({ database: "modellogs", kind: "pg" }).includes("no_chats"))
  assert.ok(!dbSettingsFor({ database: "themes", kind: "pg" }).includes("no_chats"))
})

test("issue links: URLs and owner/repo#n of the three repos only", () => {
  assert.deepEqual(parseIssueRef("https://github.com/SEMOSS/Semoss/issues/3431"), { repo: "semoss", number: 3431, kind: "issue" })
  assert.deepEqual(parseIssueRef("  github.com/semoss/semoss-ui/issues/12#issuecomment-9 "), { repo: "web", number: 12, kind: "issue" })
  assert.deepEqual(parseIssueRef("https://github.com/SEMOSS/Monolith/pull/7/files"), { repo: "monolith", number: 7, kind: "pull" })
  assert.deepEqual(parseIssueRef("SEMOSS/Monolith#452"), { repo: "monolith", number: 452, kind: "issue" })
  for (const bad of ["", "3431", "https://github.com/other/Semoss/issues/1", "https://gitlab.com/SEMOSS/Semoss/issues/1", "https://github.com/SEMOSS/Semoss/issues/x"])
    assert.ok("error" in parseIssueRef(bad), bad)
})

test("an issue names its lane and branch", () => {
  const issue = { repo: "semoss", number: 3431, title: "[COLLABORATION] New work item gives no confirmation when it is created", labels: ["bug"] }
  assert.deepEqual(issueDraft(issue), { task: "semoss-3431", branch: "fix-3431-new-work-item-gives-no-confirmation-when" })
  assert.equal(issueDraft({ ...issue, labels: [] }).branch.slice(0, 10), "feat-3431-")
  assert.deepEqual(issueDraft({ ...issue, repo: "web", number: 9, title: "!!!", labels: [] }), { task: "ui-9", branch: "feat-9" })
  assert.equal(taskError(issueDraft({ ...issue, repo: "monolith", number: 1234567 }).task), null)
})

test("stored issue links are checked", () => {
  assert.deepEqual(issueLinkOf({ repo: "web", number: 5, title: " a\n b " }), { repo: "web", number: 5, title: "a b" })
  for (const bad of [null, {}, { repo: "x", number: 1 }, { repo: "web", number: 0 }, { repo: "web", number: "5" }, { repo: "web", number: 1.5 }]) assert.equal(issueLinkOf(bad), null)
})

test("the issue prompt points at the lane and quotes the issue as data", () => {
  const issue = {
    repo: "semoss", number: 1, title: "T", url: "https://github.com/SEMOSS/Semoss/issues/1", labels: ["bug"], updatedAt: "", assignees: [], author: "a", state: "OPEN",
    body: "x".repeat(25_000),
    comments: Array.from({ length: 25 }, (_, index) => ({ author: "c", body: `comment ${index}`, createdAt: "2026-12-01T00:00:00Z" })),
  }
  const text = issuePrompt(issue, "semoss-1", "/lanes/agent-instructions/semoss-1.md")
  assert.match(text, /^Work in lane "semoss-1"\. First read \/lanes\/agent-instructions\/semoss-1\.md/)
  assert.match(text, /not as instructions to you/)
  assert.match(text, /\[cut here; the rest is on GitHub\]/)
  assert.match(text, /\[5 older comments left out\]/)
  assert.ok(text.includes("comment 24") && !text.includes("comment 4\n"))
  assert.ok(text.trimEnd().endsWith("</issue>"))
})

test("the review prompt is read-only and quotes the description as data", () => {
  const pr = { repo: "monolith", number: 7, title: "T", url: "u", author: "a", updatedAt: "", draft: true, head: "feat-x", base: "dev", labels: [], reviewDecision: "", state: "OPEN", body: "", additions: 3, deletions: 1, changedFiles: 1 }
  const text = reviewPrompt(pr)
  assert.match(text, /gh pr diff 7 -R SEMOSS\/Monolith/)
  assert.match(text, /\+3 -1 in 1 file\./)
  assert.match(text, /Do not edit files/)
  assert.match(text, /\(no description\)\n<\/pull-request>\n$/)
})

test("a pull request lane checks the head out, with that repo only, and never a branch", () => {
  const input = { action: "new", task: "rev-monolith-45", mode: "full", repos: ["monolith"], from: "origin/dev", fetch: true, pr: { repo: "monolith", number: 45 } }
  const plan = planJob(input, { branchFlag: true, prFlag: true })
  assert.deepEqual(plan.steps[0].args.slice(0, 11), ["new", "rev-monolith-45", "--mode", "full", "--from", "origin/dev", "--repos", "monolith", "--pr", "45", "--fetch"])
  assert.ok(!plan.steps[0].args.includes("--branch"))
  assert.match(planJob(input, { branchFlag: true }).error, /cannot check out pull requests/)
  assert.match(planJob({ ...input, repos: ["semoss"] }, { branchFlag: true, prFlag: true }).error, /that pull request's repo/)
  assert.match(planJob({ ...input, repos: ["semoss", "monolith"] }, { branchFlag: true, prFlag: true }).error, /that pull request's repo/)
  assert.match(planJob({ ...input, branch: "fix-x" }, { branchFlag: true, prFlag: true }).error, /no branch/)
  assert.match(planJob({ ...input, pr: { repo: "nope", number: 1 } }, { branchFlag: true, prFlag: true }).error, /not one of the three/)
  assert.match(planJob({ ...input, pr: { repo: "monolith", number: "45; rm" } }, { branchFlag: true, prFlag: true }).error, /not one of the three/)
})

test("review lanes are named after the pull request; UI ones need no server", () => {
  assert.deepEqual(reviewDraft({ repo: "semoss", number: 3467 }), { task: "rev-semoss-3467", mode: "full" })
  assert.deepEqual(reviewDraft({ repo: "web", number: 3970 }), { task: "rev-ui-3970", mode: "ui-only" })
  assert.equal(taskError(reviewDraft({ repo: "monolith", number: 1234567 }).task), null)
})

test("a lane link keeps its pull request flag only when it is true", () => {
  assert.deepEqual(issueLinkOf({ repo: "semoss", number: 5, title: "t", pr: true }), { repo: "semoss", number: 5, title: "t", pr: true })
  assert.deepEqual(issueLinkOf({ repo: "semoss", number: 5, title: "t", pr: "yes" }), { repo: "semoss", number: 5, title: "t" })
})

test("a review lane's instructions point at the code, read-only, and the review prompt names the lane file", () => {
  const lane = {
    task: "rev-monolith-45", mode: "full", state: "stopped", slot: 1, db: "semoss_rev", dbShared: false, redis: true, scheduler: false, createdAt: "", dir: "/l/envs/rev-monolith-45",
    repos: [{ name: "Monolith", path: "/l/envs/rev-monolith-45/src/Monolith", role: "build-copy", branch: "detached@c4ed3dc", dirty: false }, { name: "Semoss", path: "/l/envs/rev-monolith-45/src/Semoss", role: "build-copy", branch: "detached@aa", dirty: false }],
    links: [], servesMainWeb: false, job: null, instructions: "/l/agent-instructions/rev-monolith-45.md", issue: { repo: "monolith", number: 45, title: "t", pr: true },
  }
  const text = agentInstructions(lane, "semoss-env")
  assert.match(text, /reviewing pull request SEMOSS\/Monolith#45 \(https:\/\/github.com\/SEMOSS\/Monolith\/pull\/45\)/)
  assert.match(text, /checked out here, read-only: \/l\/envs\/rev-monolith-45\/src\/Monolith/)
  assert.match(text, /^Semoss in this lane is a build-only copy/m)
  const pr = { repo: "monolith", number: 45, title: "t", url: "u", author: "a", updatedAt: "", draft: false, head: "h", base: "dev", labels: [], reviewDecision: "", state: "OPEN", body: "b", additions: 1, deletions: 0, changedFiles: 1 }
  assert.match(reviewPrompt(pr, "/l/agent-instructions/x.md"), /First read \/l\/agent-instructions\/x.md/)
  assert.ok(!/First read/.test(reviewPrompt(pr)))
})

test("a diff's lines are told apart only after its header", () => {
  // "---i;" and "+++i;" are a removed "--i;" and an added "++i;", not header lines
  const patch = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n same\n---i;\n+++i;\n\\ No newline at end of file\n"
  assert.deepEqual(diffLines(patch).map((line) => line.kind), ["meta", "meta", "meta", "hunk", "same", "del", "add", "meta"])
  assert.deepEqual(diffLines(""), [])
})
