import { kit } from "@/lib/lanes/config"
import { guard } from "@/lib/lanes/guard"
import { startJob } from "@/lib/lanes/jobs"
import { planJob, taskError } from "@/lib/lanes/logic"
import { listTasks } from "@/lib/lanes/state"

const refuse = (error: string, status: number) => Response.json({ error }, { status })

/** Starts one lane command (or a create-then-start pair) and returns its job. */
export async function POST(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked

  const { found, branchFlag, dbPlanFlag } = kit()
  if (!found) return refuse("The lane tool was not found.", 500)
  const plan = planJob(await request.json().catch(() => null), { branchFlag, dbPlanFlag })
  if ("error" in plan) return refuse(plan.error, 400)

  if (plan.lane) {
    const lanes = listTasks()
    if (plan.action === "new") {
      const clash = taskError(plan.lane, lanes)
      if (clash) return refuse(clash, 409)
    } else if (!lanes.includes(plan.lane)) return refuse(`There is no lane named "${plan.lane}".`, 404)
  }

  const job = startJob(plan)
  return "error" in job ? refuse(job.error, 409) : Response.json(job)
}
