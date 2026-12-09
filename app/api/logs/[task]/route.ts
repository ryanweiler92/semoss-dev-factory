import { guard } from "@/lib/lanes/guard"
import { readLog } from "@/lib/lanes/logs"

/** A lane's log files, and the text of one of them (`file`) from byte `from` on. Without `from`: its last part. */
export async function GET(request: Request, { params }: { params: Promise<{ task: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const query = new URL(request.url).searchParams
  const from = query.get("from")
  const found = readLog((await params).task, query.get("file"), from === null ? null : Number(from))
  return found ? Response.json(found) : Response.json({ error: "No such lane." }, { status: 404 })
}
