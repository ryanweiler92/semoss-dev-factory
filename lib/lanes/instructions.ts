// The agent instruction files, one per lane (their text: agentInstructions in logic.ts). They are kept
// beside the lanes, never inside a lane's own folder: semoss-env deletes that folder when the lane is
// removed, and a file written into it at that moment would make the removal fail.
// Only node imports, so `node --test` can load this file as it is.
import fs from "node:fs"
import path from "node:path"

/** Makes `dir` hold one `<lane>.md` per entry and no other .md file. Returns the path of each file that is in place. */
export function keepInstructions(dir: string, texts: Map<string, string>): Map<string, string> {
  const placed = new Map<string, string>()
  for (const [task, text] of texts) {
    const file = path.join(dir, `${task}.md`)
    try {
      let old: string | null = null
      try {
        old = fs.readFileSync(file, "utf8")
      } catch {}
      if (old !== text) {
        fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(`${file}.tmp`, text) // renamed into place, so a reader never sees half a file
        fs.renameSync(`${file}.tmp`, file)
      }
      placed.set(task, file)
    } catch {} // a folder that cannot be written: the lane has no file, and the page offers nothing to copy
  }
  try {
    for (const name of fs.readdirSync(dir)) {
      const task = name.match(/^(.+)\.md(\.tmp)?$/)?.[1]
      if (task && !placed.has(task)) fs.rmSync(path.join(dir, name), { force: true })
    }
  } catch {}
  return placed
}
