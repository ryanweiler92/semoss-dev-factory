import { guard } from "@/lib/lanes/guard"
import { PULL_FILTERS, type PullFilter, type PullSummary, REPO_KEYS, type RepoKey } from "@/lib/lanes/logic"
import { probes } from "@/lib/lanes/probes"

// same one-minute memory as the issue list: gh is slow and rate limited
const cache = new Map<string, { at: number; value: Promise<PullSummary[]> }>()
function cachedPulls(repo: RepoKey, filter: PullFilter, search: string) {
  const key = JSON.stringify([repo, filter, search])
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit.value
  const value = probes.pulls(repo, filter, search)
  value.catch(() => cache.delete(key))
  cache.set(key, { at: Date.now(), value })
  return value
}

/** Open pull requests of one repo or all three. ?filter=review (asks you to review), mine, or all. ?q= searches. */
export async function GET(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  const query = new URL(request.url).searchParams
  const repo = query.get("repo") ?? "all"
  const filter = (query.get("filter") ?? "review") as PullFilter
  if ((repo !== "all" && !REPO_KEYS.includes(repo as RepoKey)) || !PULL_FILTERS.includes(filter)) return Response.json({ error: "Unknown repo or filter." }, { status: 400 })
  const search = (query.get("q") ?? "").trim().slice(0, 200)
  const repos = repo === "all" ? [...REPO_KEYS] : [repo as RepoKey]
  const results = await Promise.allSettled(repos.map((key) => cachedPulls(key, filter, search)))
  const pulls = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
  pulls.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const errors = [...new Set(results.flatMap((result) => (result.status === "rejected" ? [String((result.reason as Error).message ?? result.reason)] : [])))]
  return Response.json({ pulls, errors })
}
