import { guard } from "@/lib/lanes/guard"
import { probes } from "@/lib/lanes/probes"
import { lanePath } from "@/lib/lanes/state"

/** What one of a lane's checkouts changed since it left dev: its files, or with ?file=<path> that file's diff. Read fresh each time. */
export async function GET(request: Request, { params }: { params: Promise<{ task: string; repo: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const { task, repo } = await params
  const checkout = lanePath(task, repo)
  if (!checkout) return Response.json({ error: "No such lane or repo." }, { status: 404 })
  const file = new URL(request.url).searchParams.get("file")
  try {
    return Response.json(file ? await probes.fileDiff(checkout, file) : await probes.changes(checkout))
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 })
  }
}
