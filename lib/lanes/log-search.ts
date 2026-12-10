// Search across one lane's log files, entry by entry (an error with its stack trace is one entry), and
// read a file around one spot. Only files in the lane's own log folders are read, found by name.
import fs from "node:fs"
import path from "node:path"

import { ENVS_DIR } from "./config"
import { type Level, continues, lineHead } from "./log-entries"
import { TASK_RE, pickLogs } from "./logic"

export type LogFileInfo = { name: string; size: number; modified: string; current: boolean }
export type Hit = { file: string; line: number | null; offset: number; time: number | null; level: Level | null; text: string; cut: boolean }
export type FileResult = { file: string; total: number; hits: Hit[]; size: number; partial: boolean }
export type SearchOptions = { matcher: RegExp | null; levels: Level[] | null; since: number | null; file: string; older: boolean; limit: number }

const FOLDERS = ["tomcat/logs", "runtime/redis"]
const SCAN_LIMIT = 96 * 1024 * 1024 // a bigger file is searched in its last part only
const ENTRY_LINES = 120
const LINE_CHARS = 4000

function laneDir(task: string): string | null {
  const dir = path.join(ENVS_DIR, task)
  return TASK_RE.test(task) && fs.existsSync(path.join(dir, "env.json")) ? dir : null
}

/** Every log file of the lane: the newest of each kind under its short name, older days under their own file name. */
function listAll(dir: string): (LogFileInfo & { path: string })[] {
  return FOLDERS.flatMap((folder) => {
    const full = path.join(dir, folder)
    let names: string[] = []
    try {
      names = fs
        .readdirSync(full, { withFileTypes: true })
        .filter((entry) => entry.isFile() && /^[^.].*\.(log|out|txt)$/.test(entry.name))
        .map((entry) => entry.name)
    } catch {}
    const current = new Map(pickLogs(names).map(({ name, file }) => [file, name]))
    return names.flatMap((file) => {
      try {
        const stat = fs.statSync(path.join(full, file))
        return [{ name: current.get(file) ?? file, path: path.join(full, file), size: stat.size, modified: stat.mtime.toISOString(), current: current.has(file) }]
      } catch {
        return []
      }
    })
  }).sort((a, b) => Number(b.current) - Number(a.current) || b.modified.localeCompare(a.modified))
}

export function logFiles(task: string): LogFileInfo[] | null {
  const dir = laneDir(task)
  return dir ? listAll(dir).map(({ name, size, modified, current }) => ({ name, size, modified, current })) : null
}

/** Calls onLine for every line of the file from byte `start` on, with its byte offset. */
async function eachLine(file: string, start: number, onLine: (line: string, offset: number) => void) {
  const handle = await fs.promises.open(file, "r")
  try {
    const chunk = Buffer.alloc(1024 * 1024)
    let carry = Buffer.alloc(0)
    let position = start
    let lineStart = start
    for (;;) {
      const { bytesRead } = await handle.read(chunk, 0, chunk.length, position)
      if (!bytesRead) break
      position += bytesRead
      const data = carry.length ? Buffer.concat([carry, chunk.subarray(0, bytesRead)]) : chunk.subarray(0, bytesRead)
      let from = 0
      for (let end = data.indexOf(0x0a); end !== -1; end = data.indexOf(0x0a, from)) {
        const raw = data.subarray(from, end > from && data[end - 1] === 0x0d ? end - 1 : end)
        onLine(raw.length > LINE_CHARS * 4 ? raw.subarray(0, LINE_CHARS * 4).toString("utf8") : raw.toString("utf8"), lineStart)
        lineStart += end + 1 - from
        from = end + 1
      }
      carry = Buffer.from(data.subarray(from))
    }
    if (carry.length) onLine(carry.toString("utf8"), lineStart)
  } finally {
    await handle.close()
  }
}

async function searchFile(file: { name: string; path: string; size: number }, options: SearchOptions): Promise<FileResult> {
  const start = Math.max(0, file.size - SCAN_LIMIT)
  const fromTop = start === 0
  const hits: Hit[] = []
  let total = 0
  let lineNo = 0
  let lastTime: number | null = null
  let entry: { offset: number; line: number; lines: string[]; level: Level | null; time: number | null; cut: boolean } | null = null
  let skippingHalfLine = !fromTop

  const finish = () => {
    if (!entry) return
    const level = entry.level ?? "info"
    if (options.levels && !options.levels.includes(level)) return
    if (options.since !== null && (entry.time ?? 0) < options.since) return
    const text = entry.lines.join("\n")
    if (options.matcher) {
      options.matcher.lastIndex = 0
      if (!options.matcher.test(text)) return
    }
    total += 1
    hits.push({ file: file.name, line: fromTop ? entry.line : null, offset: entry.offset, time: entry.time, level: entry.level, text, cut: entry.cut })
    if (hits.length > options.limit) hits.shift() // only the newest are kept
  }

  await eachLine(file.path, start, (raw, offset) => {
    lineNo += 1
    if (skippingHalfLine) {
      skippingHalfLine = false // the scan began mid-line
      return
    }
    const line = raw.length > LINE_CHARS ? raw.slice(0, LINE_CHARS) + " [line cut]" : raw
    if (entry && (line === "" || continues(line))) {
      if (entry.lines.length < ENTRY_LINES) entry.lines.push(line)
      else entry.cut = true
      return
    }
    finish()
    const head = lineHead(line)
    lastTime = head?.time ?? lastTime
    entry = { offset, line: lineNo, lines: [line], level: head?.level ?? null, time: head?.time ?? lastTime, cut: false }
  })
  finish()
  return { file: file.name, total, hits: hits.reverse(), size: file.size, partial: !fromTop }
}

/** Search one lane; null when there is no such lane. */
export async function searchLogs(task: string, options: SearchOptions): Promise<{ files: LogFileInfo[]; results: FileResult[] } | null> {
  const dir = laneDir(task)
  if (!dir) return null
  const all = listAll(dir)
  const chosen = all.filter((file) => (options.file === "all" ? file.current || options.older : file.name === options.file))
  const results = await Promise.all(chosen.map((file) => searchFile(file, options)))
  return { files: all.map(({ name, size, modified, current }) => ({ name, size, modified, current })), results }
}

/** Whole lines of one file around byte `offset`: some before it, more after it. */
export async function readAround(task: string, name: string, offset: number): Promise<{ file: string; lines: { text: string; offset: number }[]; size: number } | null> {
  const dir = laneDir(task)
  const file = dir ? listAll(dir).find((other) => other.name === name) : null
  if (!file || !Number.isFinite(offset)) return null
  const from = Math.max(0, Math.min(offset, file.size) - 24 * 1024)
  const to = Math.min(file.size, offset + 96 * 1024)
  const handle = await fs.promises.open(file.path, "r")
  let text = ""
  try {
    const buffer = Buffer.alloc(to - from)
    await handle.read(buffer, 0, buffer.length, from)
    text = buffer.toString("utf8")
  } finally {
    await handle.close()
  }
  const lines: { text: string; offset: number }[] = []
  let at = from
  const parts = text.split("\n")
  parts.forEach((part, index) => {
    const bytes = Buffer.byteLength(part, "utf8") + 1
    // the first and last pieces may be cut mid-line
    if (!(index === 0 && from > 0) && !(index === parts.length - 1 && to < file.size) && !(index === parts.length - 1 && part === "")) lines.push({ text: part.length > LINE_CHARS ? part.slice(0, LINE_CHARS) + " [line cut]" : part, offset: at })
    at += bytes
  })
  return { file: file.name, lines, size: file.size }
}
