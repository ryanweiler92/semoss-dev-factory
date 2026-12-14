// What a checkout changed since it left dev, asked of git. Git only reads here: no index refresh (an agent may be
// using the checkout), and a path is a path, never a pattern or an option.
// Only node: imports and erasable types, so `node --test` can load this file as it is.
import { execFile } from "node:child_process"
import fs from "node:fs"
import { promisify } from "node:util"

import type { FileChange, FileDiff, RepoChanges } from "./logic"

const run = promisify(execFile)
const MAX_FILES = 1000 // changed files listed per checkout
const DIFF_LIMIT = 256 * 1024 // how much of one file's diff the page gets
const PATCH = ["--no-color", "--no-ext-diff"] // the user's git config does not get to change what a diff looks like

/** `differs`: this command exits 1 when it found a difference. */
async function git(repo: string, args: string[], differs = false): Promise<string> {
  if (!fs.existsSync(repo)) throw new Error("This checkout's folder is missing.")
  try {
    return (await run("git", ["--no-optional-locks", "--literal-pathspecs", ...args], { cwd: repo, maxBuffer: 32 * 1024 * 1024 })).stdout
  } catch (error) {
    const { code, stdout, stderr, message } = error as { code?: unknown; stdout?: string; stderr?: string; message?: string }
    if (differs && code === 1) return stdout ?? ""
    throw new Error(`git: ${(stderr || message || "unknown error").trim().split("\n")[0]}`)
  }
}

/** The commit where the checkout left `ref`, so what dev got later is not counted as the lane's change. */
const leftAt = async (repo: string, ref: string) => (await git(repo, ["merge-base", ref, "HEAD"])).trim()

/** Commits since the checkout left `ref`, edits that are not committed, and files git does not track yet. Throws with git's message. */
export async function readChanges(repo: string, ref: string): Promise<RepoChanges> {
  const base = await leftAt(repo, ref)
  const [tracked, others] = await Promise.all([
    git(repo, ["diff", "--numstat", "--no-renames", "-z", base]),
    git(repo, ["ls-files", "--others", "--exclude-standard", "-z"]),
  ])
  const count = (text: string) => (text === "-" ? null : Number(text)) // a binary file has "-" for both
  const files = [
    ...tracked.split("\0").filter(Boolean).map((entry): FileChange => {
      // a tab after the second one is part of the file's name
      const [added, deleted, ...name] = entry.split("\t")
      return { path: name.join("\t"), added: count(added), deleted: count(deleted), untracked: false }
    }),
    ...others.split("\0").filter(Boolean).map((path): FileChange => ({ path, added: null, deleted: null, untracked: true })),
  ].sort((a, b) => (a.path < b.path ? -1 : 1))
  return { base: base.slice(0, 10), files: files.slice(0, MAX_FILES), more: Math.max(0, files.length - MAX_FILES) }
}

/** One file's diff. `file` is whatever the browser sent. */
export async function readFileDiff(repo: string, ref: string, file: string): Promise<FileDiff> {
  // a file is read from disk as it is only when git itself lists exactly this path as untracked in this checkout
  const untracked = (await git(repo, ["ls-files", "--others", "--exclude-standard", "-z", "--", file])) === `${file}\0`
  const text = untracked
    ? await git(repo, ["diff", "--no-index", ...PATCH, "--", "/dev/null", file], true)
    : await git(repo, ["diff", ...PATCH, await leftAt(repo, ref), "--", file])
  return { text: text.slice(0, DIFF_LIMIT), cut: text.length > DIFF_LIMIT }
}
