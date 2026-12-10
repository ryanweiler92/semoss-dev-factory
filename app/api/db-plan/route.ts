import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { CLI, LANES_ROOT, kit } from "@/lib/lanes/config"
import { guard } from "@/lib/lanes/guard"
import { dbPlanArg } from "@/lib/lanes/logic"

const run = promisify(execFile)

/** What each lane database would get, from `semoss-env db-plan --json`; ?plan=<json overrides>&rooms=1 */
export async function GET(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  if (!kit().dbPlanFlag) return Response.json({ error: "This copy of semoss-env has no per-database settings." }, { status: 404 })

  const params = new URL(request.url).searchParams
  let overrides: unknown = undefined
  try {
    overrides = params.get("plan") ? JSON.parse(params.get("plan") as string) : undefined
  } catch {
    return Response.json({ error: "Unreadable plan." }, { status: 400 })
  }
  const arg = dbPlanArg(overrides)
  if (typeof arg !== "string") return Response.json(arg, { status: 400 })

  const args = ["db-plan", "--json", ...(arg ? ["--db-plan", arg] : []), ...(params.get("rooms") === "1" ? ["--with-rooms"] : [])]
  try {
    const { stdout } = await run(CLI, args, { encoding: "utf8", timeout: 20_000, env: { ...process.env, LANES_ROOT } })
    return Response.json(JSON.parse(stdout))
  } catch (err) {
    const text = String((err as { stderr?: string }).stderr || (err as Error).message).trim()
    return Response.json({ error: text.split("\n").pop() }, { status: 500 })
  }
}
