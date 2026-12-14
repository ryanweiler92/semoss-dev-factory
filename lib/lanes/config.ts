import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { cliConstants } from "./logic"

// LANES_DEMO=1 (set by `pnpm demo`) swaps the machine probes for stand-ins; see probes.ts.
export const DEMO = process.env.LANES_DEMO === "1"
export const LANES_ROOT = path.resolve(process.env.LANES_ROOT ?? path.join(os.homedir(), "Documents/SEMOSS/workspace/.lanes"))
export const ENVS_DIR = path.join(LANES_ROOT, "envs")
export const CLI = path.join(LANES_ROOT, "bin/semoss-env")
export const JOBS_DIR = path.join(LANES_ROOT, "ui-jobs")
export const INSTRUCTIONS_DIR = path.join(LANES_ROOT, "agent-instructions")
export const ISSUES_DIR = path.join(LANES_ROOT, "ui-issues")
export const LAUNCH_DIR = path.join(LANES_ROOT, "agent-launch")
export const PREFS_FILE = path.join(LANES_ROOT, "ui-prefs.json")

// Read on every call: the tool can be re-installed while this server runs.
export function kit() {
  let source = ""
  try {
    source = fs.readFileSync(CLI, "utf8")
  } catch {}
  const { constants, configError } = source.includes('add_parser("config"') ? askTool() : { constants: cliConstants(source), configError: "" }
  const has = (text: string) => source.includes(text)
  return {
    found: source !== "",
    branchFlag: has('"--branch"'),
    checkoutFlag: has('"--checkout"'),
    dbPlanFlag: has('"--db-plan"'),
    prFlag: has('"--pr"'),
    uiBuildFlag: has('add_parser("ui-build"'),
    syncConfigFlag: has('add_parser("sync-config"'),
    constants,
    configError,
  }
}

// Kits from this repo read lanes.env, so ask them; cached until the tool or lanes.env changes.
let asked: { stamp: string; constants: Record<string, string>; configError: string } | null = null
function askTool() {
  const mtime = (file: string) => {
    try {
      return String(fs.statSync(file).mtimeMs)
    } catch {
      return "-"
    }
  }
  const stamp = `${mtime(CLI)}:${mtime(path.join(LANES_ROOT, "lanes.env"))}`
  if (asked?.stamp === stamp) return asked
  try {
    const out = execFileSync(CLI, ["config", "--json"], { encoding: "utf8", timeout: 10_000, env: { ...process.env, LANES_ROOT } })
    const { values, missing } = JSON.parse(out) as { values: Record<string, string>; missing: string[] }
    asked = { stamp, constants: values, configError: missing.length ? `Not found on this machine (check lanes.env): ${missing.join(", ")}` : "" }
  } catch (err) {
    const text = String((err as { stderr?: string }).stderr || (err as Error).message).trim()
    asked = { stamp, constants: {}, configError: `semoss-env config failed: ${text.split("\n").pop()}` }
  }
  return asked
}
