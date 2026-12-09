// A lane's log files, read the way a command's output is: from a byte offset, as often as the page asks.
import fs from "node:fs"
import path from "node:path"

import { ENVS_DIR } from "./config"
import { CHUNK, readChunk } from "./jobs"
import { type LogFile, type LogPart, TASK_RE, logStart, pickLogs } from "./logic"

const TAIL = 256 * 1024 // how much of a log is shown when it is opened

/** The lane's current logs: its Tomcat's, then its Redis's. Links are left out, so nothing outside these folders is ever read. */
function listLogs(dir: string): LogFile[] {
  return [path.join(dir, "tomcat/logs"), path.join(dir, "runtime/redis")].flatMap((folder) => {
    let entries: fs.Dirent[] = []
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true })
    } catch {}
    return pickLogs(entries.filter((entry) => entry.isFile()).map((entry) => entry.name)).map(({ name, file }) => ({ name, path: path.join(folder, file) }))
  })
}

/** One read of a lane's logs, or null when there is no such lane. `wanted` is a name from an earlier read's list, never a path. */
export function readLog(task: string, wanted: string | null, from: number | null): LogPart | null {
  const dir = path.join(ENVS_DIR, task)
  if (!TASK_RE.test(task) || !fs.existsSync(path.join(dir, "env.json"))) return null
  const files = listLogs(dir)
  const asked = files.find((file) => file.name === wanted)
  const log = asked ?? files[0]
  if (!log) return { files, file: null, text: "", next: 0, skipped: false }

  let size = 0
  let fresh = false
  try {
    const stat = fs.statSync(log.path)
    size = stat.size
    // written to a moment ago: it may end in half a line, which then waits for the next read
    fresh = Date.now() - stat.mtimeMs < 3000
  } catch {}
  // an offset only means something in the file it came from
  const { start, skipped } = logStart(asked ? from : null, size, TAIL, CHUNK)
  const { text, next } = readChunk(log.path, start, fresh)
  // after a jump the read starts mid-line: begin at the next whole one
  return { files, file: log.name, text: skipped ? text.slice(text.indexOf("\n") + 1) : text, next, skipped }
}
