import { guard } from "@/lib/lanes/guard"
import { readJob } from "@/lib/lanes/jobs"

/** A job's state plus its output from byte `from` on. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const from = Number(new URL(request.url).searchParams.get("from")) || 0
  const found = readJob((await params).id, from)
  return found ? Response.json(found) : Response.json({ error: "No such job." }, { status: 404 })
}
