// Runs real git in a throwaway repository: nothing outside its temp folder is read or changed.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

import { readChanges, readFileDiff } from "./changes.ts"

test("a checkout's changes since it left dev: its commits, edits and new files, and nothing from outside it", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lanes-changes-"))
  try {
    const repo = path.join(root, "repo")
    fs.mkdirSync(repo)
    const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }
    const git = (...args) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@localhost", ...args], { cwd: repo, encoding: "utf8", env })
    const write = (name, text) => fs.writeFileSync(path.join(repo, name), text)
    const dev = () => git("update-ref", "refs/remotes/origin/dev", "HEAD")

    git("init", "-q", "-b", "lane")
    write(".gitignore", "secret.env\n")
    write("kept.txt", "one\n")
    write("edited.txt", "one\ntwo\n")
    git("add", ".")
    git("commit", "-q", "-m", "where the lane leaves dev")
    // dev moves on after the lane left it: that is not a change of the lane
    git("checkout", "-q", "-b", "dev")
    write("kept.txt", "one\nlater\n")
    git("commit", "-q", "-a", "-m", "later on dev")
    dev()
    git("checkout", "-q", "lane")
    // the lane: a commit, an edit that is not committed, a staged binary file, a new file, an ignored one
    write("committed.txt", "new\n")
    git("add", "committed.txt")
    git("commit", "-q", "-m", "the lane's own commit")
    write("edited.txt", "one\n2\n")
    fs.writeFileSync(path.join(repo, "logo.bin"), Buffer.from([0, 1, 2, 0]))
    git("add", "logo.bin")
    write("new file.txt", "hello\n")
    write("secret.env", "TOKEN=1\n")
    fs.writeFileSync(path.join(root, "outside.txt"), "not this lane's\n")
    const index = fs.readFileSync(path.join(repo, ".git/index"))

    const found = await readChanges(repo, "origin/dev")
    assert.deepEqual(found.files, [
      { path: "committed.txt", added: 1, deleted: 0, untracked: false },
      { path: "edited.txt", added: 1, deleted: 1, untracked: false },
      { path: "logo.bin", added: null, deleted: null, untracked: false },
      { path: "new file.txt", added: null, deleted: null, untracked: true },
    ])
    assert.equal(found.more, 0)
    assert.match((await readFileDiff(repo, "origin/dev", "edited.txt")).text, /\n-two\n\+2\n/)
    assert.match((await readFileDiff(repo, "origin/dev", "committed.txt")).text, /\n\+new\n/)
    assert.match((await readFileDiff(repo, "origin/dev", "new file.txt")).text, /\n\+hello\n/)

    // only a file git lists as untracked is read from disk: not an ignored one, and nothing outside the checkout
    assert.equal((await readFileDiff(repo, "origin/dev", "secret.env")).text, "")
    await assert.rejects(readFileDiff(repo, "origin/dev", "../outside.txt"), /outside repository/)
    await assert.rejects(readFileDiff(repo, "origin/dev", path.join(root, "outside.txt")), /outside repository/)
    // a path is never a pattern or an option
    assert.equal((await readFileDiff(repo, "origin/dev", "*")).text, "")
    assert.equal((await readFileDiff(repo, "origin/dev", `--output=${path.join(root, "written")}`)).text, "")
    assert.ok(!fs.existsSync(path.join(root, "written")))

    await assert.rejects(readChanges(repo, "origin/nope"), /^Error: git: /)
    await assert.rejects(readChanges(path.join(root, "gone"), "origin/dev"), /folder is missing/)
    assert.ok(index.equals(fs.readFileSync(path.join(repo, ".git/index"))), "reading leaves the checkout's index as it was")
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
