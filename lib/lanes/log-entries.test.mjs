// Run with `pnpm test`. Lines here are copied from real lane logs.
import assert from "node:assert/strict"
import test from "node:test"

import { continues, highlightParts, lineHead, makeMatcher, readLines } from "./log-entries.ts"

test("each log layout gives its level and time", () => {
  const semoss = lineHead("[ERROR] 2026-12-09 18:49:46 p.u.AbstractFileWatcher:145 [user=STARTUP] Failed to register watch key")
  assert.equal(semoss.level, "error")
  assert.equal(semoss.time, new Date(2026, 11, 9, 18, 49, 46).getTime())
  assert.equal(lineHead("[INFO ] 2026-12-09 21:23:26 p.u.i.InsightUtility:431 [user=] Successfully cleared").level, "info")
  assert.equal(lineHead("09-Dec-2026 18:49:25.511 SEVERE [main] org.apache.catalina.core.StandardContext.startInternal").level, "error")
  assert.equal(lineHead("09-Dec-2026 18:49:25.511 WARNING [main] x").level, "warn")
  assert.equal(lineHead('127.0.0.1 - - [09/Dec/2026:18:49:49 -0500] "GET /Monolith/health/ready HTTP/1.1" 200 41').level, "info")
  assert.equal(lineHead('127.0.0.1 - - [09/Dec/2026:18:49:49 -0500] "POST /Monolith/api/engine/runPixel HTTP/1.1" 500 12').level, "error")
  assert.equal(lineHead("2476:M 09 Dec 2026 18:49:23.569 # WARNING overcommit_memory is set to 0").level, "warn")
  assert.equal(lineHead("2026-12-09 18:49:46,123 ERROR gaas_tcp_server: socket closed").level, "error")
  assert.equal(lineHead("Listening for transport dt_socket at address: 8100"), null)
})

test("stack traces stay with the line above them", () => {
  for (const line of ["\tat java.base/sun.nio.fs.UnixException.translateToIOException(UnixException.java:92)", "Caused by: java.io.IOException: x", "\t... 12 more", "java.nio.file.NoSuchFileException: /x/runtime/venv"])
    assert.ok(continues(line), line)
  for (const line of ["[INFO ] 2026-12-09 21:23:26 x", "Tomcat started.", "Listening for transport dt_socket at address: 8100"]) assert.ok(!continues(line), line)
  const info = readLines([
    "[ERROR] 2026-12-09 18:49:46 p.u.AbstractFileWatcher:145 Failed",
    "java.nio.file.NoSuchFileException: /x",
    "\tat a.b(C.java:1)",
    "[INFO ] 2026-12-09 18:49:47 p.x:1 next",
    "Tomcat started.",
  ])
  assert.deepEqual(info.map((line) => [line.entry, line.level]), [[0, "error"], [0, "error"], [0, "error"], [1, "info"], [2, null]])
  assert.equal(info[4].time, info[3].time, "a line with no time takes the time before it")
})

test("searches are plain text unless asked to be a regex", () => {
  assert.ok(makeMatcher("a.b(", false, false).test("x a.b( y"))
  assert.ok("error" in makeMatcher("a.b(", true, false))
  assert.ok(!makeMatcher("Error", false, true).test("error"))
  assert.equal(makeMatcher("", false, false), null)
  assert.deepEqual(highlightParts("one Two two", makeMatcher("two", false, false)).map((part) => part.hit), [false, true, false, true])
})
