import { kit } from "@/lib/lanes/config"
import { guard } from "@/lib/lanes/guard"
import { startJob } from "@/lib/lanes/jobs"
import { writeIssueLink } from "@/lib/lanes/issue-links"
import { issueLinkOf, planJob, taskError } from "@/lib/lanes/logic"
import { listTasks } from "@/lib/lanes/state"

const refuse = (error: string, status: number) => Response.json({ error }, { status })

/** Starts one lane command (or a create-then-start pair) and returns its job. */
export async function POST(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked

  const { found, branchFlag, dbPlanFlag, prFlag } = kit()
  if (!found) return refuse("The lane tool was not found.", 500)
  const input = await request.json().catch(() => null)
  const plan = planJob(input, { branchFlag, dbPlanFlag, prFlag })
  if ("error" in plan) return refuse(plan.error, 400)

  if (plan.lane) {
    const lanes = listTasks()
    if (plan.action === "new") {
      const clash = taskError(plan.lane, lanes)
      if (clash) return refuse(clash, 409)
    } else if (!lanes.includes(plan.lane)) return refuse(`There is no lane named "${plan.lane}".`, 404)
  }

  const job = startJob(plan)
  // a lane made from an issue remembers it; any other new lane clears what an old lane of that name left
  if (plan.action === "new" && plan.lane && !("error" in job)) writeIssueLink(plan.lane, issueLinkOf((input as { issue?: unknown } | null)?.issue))
  return "error" in job ? refuse(job.error, 409) : Response.json(job)
}
