import assert from "node:assert/strict"
import test from "node:test"

import { inline, markdown } from "./markdown.ts"

test("headings, lists with task boxes, code and comments", () => {
  const blocks = markdown("<!-- hidden -->\n### Steps\n\n- [x] done\n- [ ] todo\n  more words\n\n```java\nint a = 1;\n```\n")
  assert.equal(blocks[0].kind, "heading")
  assert.equal(blocks[0].level, 3)
  assert.deepEqual(blocks[1].items.map((item) => item.checked), [true, false])
  assert.equal(blocks[1].items[1].items.map((part) => part.text).join(""), "todo more words")
  assert.deepEqual(blocks[2], { kind: "code", text: "int a = 1;", lang: "java" })
  assert.equal(blocks.length, 3)
})

test("only http links survive; html and scripts stay text", () => {
  const parts = inline("[ok](https://example.com) [bad](javascript:alert(1)) <script>x</script> and https://a.b/c.")
  assert.equal(parts.filter((part) => part.kind === "link").length, 2)
  assert.ok(parts.every((part) => part.kind !== "link" || part.href.startsWith("http")))
  assert.ok(parts.some((part) => part.kind === "text" && part.text.includes("<script>")))
})

test("bold, italic and code", () => {
  const parts = inline("a **b** *c* `d` snake_case_name")
  assert.deepEqual(parts.map((part) => part.kind), ["text", "bold", "text", "italic", "text", "code", "text"])
  assert.equal(parts.at(-1).text, " snake_case_name")
})

test("a quote holds blocks and a rule stands alone", () => {
  const blocks = markdown("> quoted line\n> - item\n\n---\n")
  assert.equal(blocks[0].kind, "quote")
  assert.equal(blocks[0].blocks[1].kind, "list")
  assert.equal(blocks[1].kind, "rule")
})
