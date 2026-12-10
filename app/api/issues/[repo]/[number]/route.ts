import { guard } from "@/lib/lanes/guard"
import { REPO_KEYS, type RepoKey } from "@/lib/lanes/logic"
import { probes } from "@/lib/lanes/probes"

/** One issue with its text and comments, read fresh each time (the prompt should carry the latest). */
export async function GET(request: Request, { params }: { params: Promise<{ repo: string; number: string }> }) {
  const blocked = guard(request)
  if (blocked) return blocked
  const { repo, number } = await params
  if (!REPO_KEYS.includes(repo as RepoKey) || !/^\d{1,7}$/.test(number)) return Response.json({ error: "No such issue." }, { status: 404 })
  try {
    return Response.json(await probes.issue({ repo: repo as RepoKey, number: Number(number) }))
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 502 })
  }
}
