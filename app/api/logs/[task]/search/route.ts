import { guard } from "@/lib/lanes/guard"
import { LEVELS, type Level, makeMatcher } from "@/lib/lanes/log-entries"
import { searchLogs } from "@/lib/lanes/log-search"

/** Search a lane's logs. ?q= (text, or a regex with regex=1), case=1, levels=error,warn, since=<ms>, file=<name>|all, older=1.
 *  With no q, levels or since it only lists the files. */
export async function GET(request: Request, { params }: { params: Promise<{ task: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const query = new URL(request.url).searchParams
  const matcher = makeMatcher(query.get("q") ?? "", query.get("regex") === "1", query.get("case") === "1")
  if (matcher && "error" in matcher) return Response.json({ error: matcher.error }, { status: 400 })
  const levels = (query.get("levels") ?? "").split(",").filter((level): level is Level => LEVELS.includes(level as Level))
  const since = Number(query.get("since")) || null
  const searching = matcher !== null || levels.length > 0 || since !== null
  const found = await searchLogs((await params).task, {
    matcher,
    levels: levels.length ? levels : null,
    since,
    file: searching ? (query.get("file") ?? "all") : "",
    older: query.get("older") === "1",
    limit: Math.min(Math.max(Number(query.get("limit")) || 200, 1), 1000),
  })
  return found ? Response.json(found) : Response.json({ error: "No such lane." }, { status: 404 })
}
