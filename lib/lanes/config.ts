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

// Read on every call: the tool can be re-installed while this server runs.
export function kit() {
  let source = ""
  try {
    source = fs.readFileSync(CLI, "utf8")
  } catch {}
  return { found: source !== "", branchFlag: source.includes('"--branch"'), constants: cliConstants(source) }
}
