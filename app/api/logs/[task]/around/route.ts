import { guard } from "@/lib/lanes/guard"
import { readAround } from "@/lib/lanes/log-search"

/** Whole lines of one log around a byte offset (?file=<name>&offset=<n>), for "show around". */
export async function GET(request: Request, { params }: { params: Promise<{ task: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const query = new URL(request.url).searchParams
  const found = await readAround((await params).task, query.get("file") ?? "", Number(query.get("offset")))
  return found ? Response.json(found) : Response.json({ error: "No such lane or log." }, { status: 404 })
}
