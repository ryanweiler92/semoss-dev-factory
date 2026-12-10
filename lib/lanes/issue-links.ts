// Which GitHub issue each lane was made for: <lanes root>/ui-issues/<lane>.json, written when the page
// creates a lane from an issue. Kept beside the lanes, like the instruction files, so removing a lane never trips on it.
import fs from "node:fs"
import path from "node:path"

import { ISSUES_DIR } from "./config"
import { type IssueLink, TASK_RE, issueLinkOf } from "./logic"

const fileOf = (task: string) => path.join(ISSUES_DIR, `${task}.json`)

export function readIssueLink(task: string): IssueLink | null {
  try {
    return issueLinkOf(JSON.parse(fs.readFileSync(fileOf(task), "utf8")))
  } catch {
    return null
  }
}

/** Links the lane to an issue, or (null) unlinks it, so a new lane never inherits an old lane's issue. */
export function writeIssueLink(task: string, link: IssueLink | null) {
  if (!TASK_RE.test(task)) return
  try {
    if (!link) return fs.rmSync(fileOf(task), { force: true })
    fs.mkdirSync(ISSUES_DIR, { recursive: true })
    fs.writeFileSync(`${fileOf(task)}.tmp`, JSON.stringify(link, null, 2) + "\n")
    fs.renameSync(`${fileOf(task)}.tmp`, fileOf(task))
  } catch {} // the lane still gets made; it just shows no issue
}

/** Drops links of lanes that are gone. A lane being created has no env.json for a while, so only old files go. */
export function pruneIssueLinks(keep: Set<string>) {
  let names: string[] = []
  try {
    names = fs.readdirSync(ISSUES_DIR)
  } catch {
    return
  }
  for (const name of names) {
    const task = name.match(/^(.+)\.json(\.tmp)?$/)?.[1]
    if (!task || keep.has(task)) continue
    try {
      if (Date.now() - fs.statSync(path.join(ISSUES_DIR, name)).mtimeMs > 6 * 3600_000) fs.rmSync(path.join(ISSUES_DIR, name), { force: true })
    } catch {}
  }
}
