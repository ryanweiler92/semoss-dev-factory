// Where a lane's logs are: its Tomcat's folder and its Redis's. The pseudo-lane "main" is the main server's own
// Tomcat logs (a reserved name, so no lane can be called that); they are only ever read.
import fs from "node:fs"
import path from "node:path"

import { ENVS_DIR, kit } from "./config"
import { TASK_RE } from "./logic"

export const MAIN_TASK = "main"

/** The folder and the log folders inside it, or null when there is no such lane (or no main server folder). */
export function logTarget(task: string): { dir: string; folders: string[] } | null {
  if (task === MAIN_TASK) {
    const home = kit().constants.TOMCAT_HOME
    return home && fs.existsSync(path.join(home, "logs")) ? { dir: home, folders: ["logs"] } : null
  }
  const dir = path.join(ENVS_DIR, task)
  return TASK_RE.test(task) && fs.existsSync(path.join(dir, "env.json")) ? { dir, folders: ["tomcat/logs", "runtime/redis"] } : null
}
