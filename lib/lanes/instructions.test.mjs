import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"

import { keepInstructions } from "./instructions.ts"

test("each lane has one instruction file, written again only when its text changes, and gone with the lane", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lanes-instructions-"))
  const dir = path.join(root, "agent-instructions")
  const at = (name) => path.join(dir, name)
  const keep = (entries) => [...keepInstructions(dir, new Map(entries))]

  assert.deepEqual(keep([["a", "one"], ["b", "two"]]), [["a", at("a.md")], ["b", at("b.md")]])
  assert.equal(fs.readFileSync(at("a.md"), "utf8"), "one")

  const first = fs.statSync(at("a.md")).ino // a rewrite puts a new file in place
  fs.writeFileSync(at("notes.txt"), "not ours")
  keep([["a", "one"]])
  assert.equal(fs.statSync(at("a.md")).ino, first, "same text: left as it is")
  assert.deepEqual(fs.readdirSync(dir).sort(), ["a.md", "notes.txt"], "b went with its lane; a file that is not ours stays")

  keep([["a", "changed"]])
  assert.equal(fs.readFileSync(at("a.md"), "utf8"), "changed")
  assert.deepEqual(fs.readdirSync(dir).sort(), ["a.md", "notes.txt"], "nothing half-written is left behind")

  assert.deepEqual([...keepInstructions(at("a.md"), new Map([["c", "x"]]))], [], "a folder that cannot be made gives no file")
  fs.rmSync(root, { recursive: true })
})
