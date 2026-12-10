// How a line of a lane's log is read: its level, its time, and whether it carries on the entry above it
// (a stack trace under an [ERROR] line belongs to that error). Used by the search on the server and the
// live view in the browser. No imports and only erasable types, so `node --test` can load this file as it is.

export type Level = "error" | "warn" | "info" | "debug"
export const LEVELS: Level[] = ["error", "warn", "info", "debug"]

const LEVEL_WORDS: Record<string, Level> = {
  FATAL: "error",
  ERROR: "error",
  SEVERE: "error",
  WARN: "warn",
  WARNING: "warn",
  INFO: "info",
  CONFIG: "info",
  DEBUG: "debug",
  TRACE: "debug",
  FINE: "debug",
  FINER: "debug",
  FINEST: "debug",
}
const MONTHS: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 }

// [ERROR] 2026-12-09 18:49:46 p.u.AbstractFileWatcher:145 ...           SEMOSS (log4j)
const SEMOSS = /^\[\s*([A-Z]+)\s*\]\s+(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/
// 09-Dec-2026 18:49:25.511 INFO [main] org.apache...                       Tomcat (juli)
const TOMCAT = /^(\d{2})-([A-Z][a-z]{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.\d+)? ([A-Z]+) /
// 2026-12-09 18:49:46,123 ERROR ... or 2026-12-09T18:49:46 WARN ...       other log4j / python layouts
const ISO = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:[.,]\d+)?\s+\[?([A-Z]+)\]?/
// 127.0.0.1 - - [09/Dec/2026:18:49:49 -0500] "GET /x HTTP/1.1" 200 41   access log
const ACCESS = /^\S+ \S+ \S+ \[(\d{2})\/([A-Z][a-z]{2})\/(\d{4}):(\d{2}):(\d{2}):(\d{2}) [^\]]*\] "[^"]*" (\d{3})/
// 2476:M 09 Dec 2026 18:49:23.569 * Ready to accept connections            Redis
const REDIS = /^\d+:[A-Z] (\d{2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.\d+)? ([.\-*#]) /

const at = (year: string, month: number, day: string, h: string, m: string, s: string) =>
  new Date(Number(year), month, Number(day), Number(h), Number(m), Number(s)).getTime()

/** The level and time a line starts with, when it starts an entry in one of the layouts above. */
export function lineHead(line: string): { level: Level | null; time: number | null } | null {
  let match = line.match(SEMOSS)
  if (match) return { level: LEVEL_WORDS[match[1]] ?? null, time: at(match[2], Number(match[3]) - 1, match[4], match[5], match[6], match[7]) }
  match = line.match(TOMCAT)
  if (match && match[2] in MONTHS) return { level: LEVEL_WORDS[match[7]] ?? null, time: at(match[3], MONTHS[match[2]], match[1], match[4], match[5], match[6]) }
  match = line.match(ISO)
  if (match) return { level: LEVEL_WORDS[match[7]] ?? null, time: at(match[1], Number(match[2]) - 1, match[3], match[4], match[5], match[6]) }
  match = line.match(ACCESS)
  if (match && match[2] in MONTHS) {
    const status = Number(match[7])
    // a failed request reads like an error, a refused one like a warning
    return { level: status >= 500 ? "error" : status >= 400 ? "warn" : "info", time: at(match[3], MONTHS[match[2]], match[1], match[4], match[5], match[6]) }
  }
  match = line.match(REDIS)
  if (match && match[2] in MONTHS) return { level: match[7] === "#" ? "warn" : "info", time: at(match[3], MONTHS[match[2]], match[1], match[4], match[5], match[6]) }
  return null
}

/** A line that belongs to the entry above it: stack frames, "Caused by", the exception line under an error. */
export function continues(line: string): boolean {
  return (
    /^\s/.test(line) ||
    /^(Caused by:|Suppressed:|\.\.\. \d+ (more|common frames omitted))/.test(line) ||
    /^([a-z][\w$]*\.)+[A-Z][\w$]*(Exception|Error|Throwable)\b/.test(line) ||
    /^Traceback \(most recent call last\)/.test(line)
  )
}

export type LineInfo = { level: Level | null; time: number | null; entry: number }

/** Level, time and entry number for each line; a continuing line takes its entry's level and time. */
export function readLines(lines: string[], first = 0): LineInfo[] {
  const out: LineInfo[] = []
  let entry = first - 1
  let level: Level | null = null
  let time: number | null = null
  for (const line of lines) {
    if (line === "" || (entry >= first && continues(line))) {
      out.push({ level, time, entry: Math.max(entry, first) })
      continue
    }
    const head = lineHead(line)
    entry += 1
    level = head?.level ?? null
    // a line with no time of its own (a println) is placed at the time of the entry before it
    time = head?.time ?? time
    out.push({ level, time, entry })
  }
  return out
}

/** A search that is either plain text or a regex; an invalid regex comes back as an error. */
export function makeMatcher(query: string, regex: boolean, matchCase: boolean): RegExp | { error: string } | null {
  if (!query) return null
  if (query.length > 300) return { error: "The search is too long (300 characters at most)." }
  try {
    return new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), matchCase ? "g" : "gi")
  } catch (error) {
    return { error: `Not a valid regex: ${(error as Error).message}` }
  }
}

/** Splits text into plain and matched parts, for highlighting. */
export function highlightParts(text: string, matcher: RegExp | null): { text: string; hit: boolean }[] {
  if (!matcher) return [{ text, hit: false }]
  const parts: { text: string; hit: boolean }[] = []
  let last = 0
  matcher.lastIndex = 0
  for (const match of text.matchAll(matcher)) {
    if (!match[0]) break // an empty match (like a lone ^) highlights nothing
    if (match.index > last) parts.push({ text: text.slice(last, match.index), hit: false })
    parts.push({ text: match[0], hit: true })
    last = match.index + match[0].length
    if (parts.length > 400) break
  }
  if (last < text.length) parts.push({ text: text.slice(last), hit: false })
  return parts
}
