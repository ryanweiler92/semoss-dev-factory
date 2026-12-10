import { guard } from "@/lib/lanes/guard"
import { isAgent, isWhere, prefsOf, promptError } from "@/lib/lanes/launch"
import { detect, prepare, readPrefs, readRuns, recordRun, start, writePrefs } from "@/lib/lanes/launcher"
import { TASK_RE } from "@/lib/lanes/logic"
import { listTasks } from "@/lib/lanes/state"
import { DEMO } from "@/lib/lanes/config"

const refuse = (error: string, status: number) => Response.json({ error }, { status })

/** What this machine can open, and the saved choice. With ?task=<lane>: the agents started in that lane. */
export async function GET(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  const task = new URL(request.url).searchParams.get("task")
  if (task !== null) return TASK_RE.test(task) ? Response.json({ runs: readRuns(task) }) : refuse("There is no such lane.", 404)
  return Response.json(detect())
}

/** Saves the choice of agent and of where it opens. */
export async function PUT(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  const input = await request.json().catch(() => null)
  const next = prefsOf(input)
  const old = readPrefs()
  writePrefs({ agent: next.agent ?? old.agent, where: next.where ?? old.where })
  return Response.json(detect())
}

/** Opens an agent in a lane with the prompt the page built. Only the choices below are ever run. */
export async function POST(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  const input = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const task = input?.task
  if (typeof task !== "string" || !TASK_RE.test(task) || !listTasks().includes(task)) return refuse("There is no such lane.", 404)
  const problem = promptError(input?.prompt)
  if (problem) return refuse(problem, 400)

  const found = detect()
  const agent = isAgent(input?.agent) ? input.agent : (found.prefs.agent ?? found.fallback.agent)
  const where = isWhere(input?.where) ? input.where : (found.prefs.where ?? found.fallback.where)
  if (!found.supported) return refuse("Starting an agent from the page works on macOS only. Copy the prompt instead.", 400)
  if (!agent || !where) return refuse("No agent or terminal was found on this machine.", 400)
  if (!found.wheres.find((option) => option.key === where)?.found) return refuse("That terminal is not installed. Choose another one.", 400)
  if (where === "desktop" && !found.agents.find((option) => option.key === agent)?.desktop) return refuse("That agent's desktop app is not installed.", 400)

  const ready = prepare(task, input!.prompt as string, agent, where)
  if ("error" in ready) return refuse(ready.error, 400)
  const failed = await start(ready.plan)
  if (failed) return refuse(`Could not open it: ${failed}`, 502)
  if (!DEMO) recordRun(task, { agent, where, note: ready.plan.note })
  return Response.json({ ok: true, note: ready.plan.note, copied: ready.plan.copied, dryRun: DEMO })
}
