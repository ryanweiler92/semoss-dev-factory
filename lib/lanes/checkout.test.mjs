import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

const tool = path.resolve(import.meta.dirname, "../../kit/bin/semoss-env")

// A UI-only lane exercises the real checkout and removal paths without a database or server.
function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "lanes-checkout-")))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const main = path.join(root, "ws/apache-tomcat-11.0.24/webapps/SemossWeb")
  const origin = path.join(root, "origin.git")
  const lane = path.join(root, "envs/example")
  const web = path.join(lane, "src/SemossWeb")
  const meta = path.join(lane, "env.json")
  const env = { PATH: process.env.PATH, HOME: root, LANES_ROOT: root, GIT_CONFIG_NOSYSTEM: "1", GIT_ALLOW_PROTOCOL: "file" }
  const git = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", ...args], { cwd, encoding: "utf8", env }).trim()
  const run = (...args) => spawnSync("python3", [tool, ...args], { cwd: root, encoding: "utf8", env })
  const create = (...args) => run("new", "example", "--mode", "ui-only", "--repos", "web", "--from", "origin/dev", ...args)
  const remove = (...args) => run("rm", "example", "--yes", ...args)

  fs.writeFileSync(path.join(root, "lanes.env"), `WS=${root}/ws\n`)
  git(root, "init", "-q", "--bare", "-b", "dev", origin)
  git(root, "init", "-q", "-b", "dev", main)
  git(main, "remote", "add", "origin", origin)
  fs.writeFileSync(path.join(main, "file"), "upstream")
  git(main, "add", "file")
  git(main, "commit", "-qm", "upstream")
  git(main, "push", "-q", "origin", "dev")
  const base = git(main, "rev-parse", "origin/dev")
  // Both the local dev tip and its working files differ from the requested start point.
  fs.writeFileSync(path.join(main, "file"), "local")
  git(main, "commit", "-qam", "local only")
  fs.writeFileSync(path.join(main, "file"), "unsaved")
  return { root, main, origin, lane, web, meta, base, git, create, remove }
}

function succeeds(result) {
  assert.equal(result.status, 0, result.stderr)
}

function refused(result, reason) {
  assert.equal(result.status, 1, result.stderr)
  assert.match(result.stderr, reason)
}

test("a full clone can use the primary checkout's branch name without sharing its files, refs or Git storage", (t) => {
  const { main, origin, web, meta, base, git, create, remove } = fixture(t)
  const before = git(main, "worktree", "list", "--porcelain")
  succeeds(create("--checkout", "clone", "--branch", "dev", "--fetch"))
  const settings = JSON.parse(fs.readFileSync(meta, "utf8"))
  assert.equal(settings.checkout, "clone")
  assert.equal(settings.repos.SemossWeb.baseCommit, base)
  assert.equal(git(web, "branch", "--show-current"), "dev")
  assert.equal(git(web, "rev-parse", "HEAD"), base)
  assert.equal(git(web, "rev-parse", "origin/dev"), base)
  assert.equal(git(web, "remote", "get-url", "origin"), origin)
  assert.equal(fs.readFileSync(path.join(web, "file"), "utf8"), "upstream")
  assert.ok(fs.statSync(path.join(web, ".git")).isDirectory())
  assert.ok(!fs.existsSync(path.join(web, ".git/objects/info/alternates")))
  assert.equal(fs.statSync(path.join(main, ".git/objects", base.slice(0, 2), base.slice(2))).nlink, 1)
  assert.equal(git(main, "worktree", "list", "--porcelain"), before)
  succeeds(remove())
  assert.equal(git(main, "worktree", "list", "--porcelain"), before)
  assert.equal(fs.readFileSync(path.join(main, "file"), "utf8"), "unsaved")
})

test("removal protects untracked files, stashes and unpushed clone commits even on another branch", (t) => {
  const { lane, main, web, git, create, remove } = fixture(t)
  succeeds(create("--checkout", "clone"))
  fs.writeFileSync(path.join(web, "new.txt"), "lane work")
  refused(remove(), /uncommitted|untracked/i)
  git(web, "stash", "push", "-qu")
  refused(remove("--force"), /stash/i)
  git(web, "stash", "pop", "-q")
  git(web, "add", "new.txt")
  git(web, "commit", "-qm", "lane only")
  refused(remove(), /unpushed/i)
  git(web, "switch", "-q", "--detach", "origin/dev")
  refused(remove("--force"), /unpushed/i)
  assert.equal(git(web, "show", "lane/example:new.txt"), "lane work")
  assert.equal(git(main, "branch", "--list", "lane/example"), "")
  git(web, "push", "-q", "origin", "lane/example")
  succeeds(remove())
  assert.ok(!fs.existsSync(lane))
})

test("a clone stays in place while a linked worktree depends on it", (t) => {
  const { root, web, git, create, remove } = fixture(t)
  const other = path.join(root, "other checkout")
  succeeds(create("--checkout", "clone"))
  git(web, "worktree", "add", "-q", "--detach", other)
  refused(remove("--force"), /linked worktree/i)
  git(web, "worktree", "remove", other)
  succeeds(remove())
})

test("a review clone starts at the PR and protects commits made on its detached HEAD", (t) => {
  const { main, web, git, create, remove } = fixture(t)
  const pr = git(main, "rev-parse", "HEAD")
  git(main, "push", "-q", "origin", "HEAD:refs/pull/17/head")
  git(main, "commit", "-qam", "main moved")
  succeeds(create("--checkout", "clone", "--pr", "17"))
  assert.equal(git(web, "branch", "--show-current"), "")
  assert.equal(git(web, "rev-parse", "HEAD"), pr)
  git(web, "commit", "-qm", "review notes", "--allow-empty")
  refused(remove("--force"), /unpushed/i)
  const notes = git(web, "rev-parse", "HEAD")
  git(web, "switch", "-qc", "another", "origin/dev")
  refused(remove("--force"), /unpushed/i)
  git(web, "push", "-q", "origin", `${notes}:refs/heads/review-notes`)
  succeeds(remove())
})

test("worktrees still reject branch collisions and older lanes remove only the original lane branch", (t) => {
  const { main, web, meta, git, create, remove } = fixture(t)
  refused(create("--checkout", "worktree", "--branch", "dev"), /already exists/)
  const before = git(main, "worktree", "list", "--porcelain")
  succeeds(create())
  assert.ok(git(main, "worktree", "list", "--porcelain").includes(web))
  const settings = JSON.parse(fs.readFileSync(meta, "utf8"))
  assert.equal(settings.checkout, "worktree")
  delete settings.checkout
  fs.writeFileSync(meta, JSON.stringify(settings))
  git(web, "switch", "-qc", "desktop")
  succeeds(remove())
  assert.equal(git(main, "worktree", "list", "--porcelain"), before)
  assert.equal(git(main, "branch", "--list", "lane/example"), "")
  assert.equal(git(main, "branch", "--list", "desktop"), "desktop")
})
