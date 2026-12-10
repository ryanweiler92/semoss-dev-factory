import { guard } from "@/lib/lanes/guard"
import { type IssueSummary, REPO_KEYS, type RepoKey } from "@/lib/lanes/logic"
import { probes } from "@/lib/lanes/probes"

// gh is slow (a second or two per repo) and rate limited, so the same question within a minute gets the same answer.
const cache = new Map<string, { at: number; value: Promise<IssueSummary[]> }>()
function cachedIssues(repo: RepoKey, search: string, mine: boolean) {
  const key = JSON.stringify([repo, search, mine])
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit.value
  const value = probes.issues(repo, search, mine)
  value.catch(() => cache.delete(key)) // never keep a failure
  cache.set(key, { at: Date.now(), value })
  return value
}

/** Open issues of one repo or all three (?repo=), newest change first. ?q= searches, ?mine=1 keeps those assigned to you. */
export async function GET(request: Request) {
  const blocked = guard(request)
  if (blocked) return blocked
  const query = new URL(request.url).searchParams
  const repo = query.get("repo") ?? "all"
  if (repo !== "all" && !REPO_KEYS.includes(repo as RepoKey)) return Response.json({ error: "Unknown repo." }, { status: 400 })
  const search = (query.get("q") ?? "").trim().slice(0, 200)
  const repos = repo === "all" ? [...REPO_KEYS] : [repo as RepoKey]
  const results = await Promise.allSettled(repos.map((key) => cachedIssues(key, search, query.get("mine") === "1")))
  const issues = results.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
  issues.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const errors = [...new Set(results.flatMap((result) => (result.status === "rejected" ? [String((result.reason as Error).message ?? result.reason)] : [])))]
  return Response.json({ issues, errors })
}
