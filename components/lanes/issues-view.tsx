"use client"

// Open issues of the three repos: a list on the left, the picked issue on the right, and a way to make a lane for it.
import { ExternalLinkIcon, PlusIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { ago, useNow } from "@/components/lanes/bits"
import { GithubText, Label, SearchBox, Segmented, useJson } from "@/components/lanes/filters"
import { PageHeader } from "@/components/lanes/lane-parts"
import { useLaneState } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { GITHUB_REPOS, type Issue, type IssueSummary, REPO_KEYS, type RepoKey, issueName, parseIssueRef } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

export const REPO_OPTIONS: { value: RepoKey | "all"; label: string }[] = [
  { value: "all", label: "All repos" },
  ...REPO_KEYS.map((key) => ({ value: key, label: GITHUB_REPOS[key].split("/")[1] })),
]

/** "semoss-3431" in the URL; null when it is not one. */
export function refFromKey(key: string | null): { repo: RepoKey; number: number } | null {
  const match = key?.match(/^(semoss|monolith|web)-(\d{1,7})$/)
  return match ? { repo: match[1] as RepoKey, number: Number(match[2]) } : null
}
export const keyOf = (ref: { repo: RepoKey; number: number }) => `${ref.repo}-${ref.number}`

/** Paste a link: an issue opens here, a pull request opens in Reviews. */
export function PasteLink({ onIssue, onPull }: { onIssue: (key: string) => void; onPull: (key: string) => void }) {
  const [text, setText] = React.useState("")
  const [problem, setProblem] = React.useState<string | null>(null)
  return (
    <form
      className="flex flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        const ref = parseIssueRef(text)
        if ("error" in ref) return setProblem(ref.error)
        setProblem(null)
        setText("")
        ;(ref.kind === "pull" ? onPull : onIssue)(keyOf(ref))
      }}
    >
      <div className="flex gap-1.5">
        <Input
          aria-label="GitHub link"
          className="h-8 w-[min(26rem,70vw)] font-mono text-[13px] placeholder:font-sans placeholder:text-sm"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste an issue or pull request link"
          value={text}
          aria-invalid={problem ? true : undefined}
          onChange={(event) => setText(event.target.value)}
        />
        <Button type="submit" variant="outline" disabled={!text.trim()}>
          Open
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  )
}

function IssueDetail({ issueKey }: { issueKey: string }) {
  const state = useLaneState()
  const router = useRouter()
  const now = useNow()
  const ref = refFromKey(issueKey)
  const { data: issue, error, loading } = useJson<Issue>(ref ? `/api/issues/${ref.repo}/${ref.number}` : null)
  const lane = ref && state.lanes.find((other) => other.issue?.repo === ref.repo && other.issue.number === ref.number)
  const canCreate = state.toolFound && Boolean(state.setup.runtimeBase)

  if (!ref) return <p className="text-sm text-muted-foreground">That is not an issue of these repos.</p>
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Reading {issueName(ref)} from GitHub...</p>
  if (error || !issue) return <p role="alert" className="text-sm text-destructive">Could not read {issueName(ref)}. {error}</p>
  return (
    <article aria-labelledby="issue-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="font-mono text-[13px]">{issueName(issue)}</span>
          <span>opened by {issue.author}</span>
          {ago(issue.updatedAt, now) && <span>changed {ago(issue.updatedAt, now)}</span>}
        </p>
        <h2 id="issue-title" className="text-xl leading-snug font-bold text-pretty">
          {issue.title}
        </h2>
        {(issue.labels.length > 0 || issue.assignees.length > 0) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {issue.labels.map((label) => (
              <Label key={label} tone={/bug/i.test(label) ? "problem" : undefined}>
                {label}
              </Label>
            ))}
            {issue.assignees.length > 0 && <span className="text-xs text-muted-foreground">assigned to {issue.assignees.join(", ")}</span>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {lane ? (
          <Button nativeButton={false} render={<Link href={`/lanes/${lane.task}?tab=agent`} />}>
            Open lane {lane.task}
          </Button>
        ) : (
          <Button disabled={!canCreate} onClick={() => router.push(`/new?issue=${issueKey}`)}>
            <PlusIcon data-icon="inline-start" />
            Make a lane for it
          </Button>
        )}
        <Button variant="outline" nativeButton={false} render={<a href={issue.url} target="_blank" rel="noreferrer" />}>
          Open on GitHub
          <ExternalLinkIcon data-icon="inline-end" />
        </Button>
      </div>
      <GithubText text={issue.body} className="rounded-lg border bg-card p-4" />
      {issue.comments.length > 0 && (
        <section aria-labelledby="comments-title" className="flex flex-col gap-3">
          <h3 id="comments-title" className="text-sm font-semibold">
            {issue.comments.length} comment{issue.comments.length === 1 ? "" : "s"}
          </h3>
          {issue.comments.map((comment, index) => (
            <div key={index} className="flex flex-col gap-1.5 border-l-2 pl-3">
              <p className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{comment.author}</span> {ago(comment.createdAt, now)}
              </p>
              <GithubText text={comment.body} />
            </div>
          ))}
        </section>
      )}
    </article>
  )
}

export function IssuesView() {
  const state = useLaneState()
  const router = useRouter()
  const params = useSearchParams()
  const now = useNow()
  const [repo, setRepo] = React.useState<RepoKey | "all">("all")
  const [mine, setMine] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const open = params.get("open")
  const query = new URLSearchParams({ repo, q: search, mine: mine ? "1" : "0" })
  const { data, error, loading } = useJson<{ issues: IssueSummary[]; errors: string[] }>(`/api/issues?${query}`)

  const pick = (key: string) => router.replace(`/issues?open=${key}`, { scroll: false })
  const laneFor = (issue: IssueSummary) => state.lanes.find((lane) => lane.issue?.repo === issue.repo && lane.issue.number === issue.number)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Issues" actions={<PasteLink onIssue={pick} onPull={(key) => router.push(`/reviews?open=${key}`)} />}>
        Open issues of {Object.values(GITHUB_REPOS).join(", ")}, read with your own gh login. Pick one to read it and make a lane for it.
      </PageHeader>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented label="Repo" options={REPO_OPTIONS} value={repo} onChange={setRepo} />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={mine} onCheckedChange={setMine} />
          Assigned to me
        </label>
        <SearchBox label="Search issues" onSearch={setSearch} className="min-w-56 flex-1 basis-56 sm:max-w-sm" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section aria-label="Open issues" className="min-w-0">
          {loading ? (
            <p role="status" className="text-sm text-muted-foreground">
              Reading issues from GitHub...
            </p>
          ) : error || !data ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : (
            <>
              {data.errors.map((problem) => (
                <p key={problem} role="alert" className="mb-2 text-sm text-destructive">
                  {problem}
                </p>
              ))}
              {data.issues.length === 0 ? (
                <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                  {mine ? "No open issues assigned to you match. Untick Assigned to me to see everyone's." : "No open issues match."}
                </p>
              ) : (
                <ul className="flex flex-col overflow-hidden rounded-lg border bg-card">
                  {data.issues.map((issue) => {
                    const key = `${issue.repo}-${issue.number}`
                    const lane = laneFor(issue)
                    return (
                      <li key={key} className="border-b last:border-b-0">
                        <button
                          type="button"
                          aria-current={open === key ? "true" : undefined}
                          onClick={() => pick(key)}
                          className={cn(
                            "flex w-full flex-col gap-1 px-3.5 py-2.5 text-left hover:bg-muted/60 focus-visible:-outline-offset-2",
                            open === key && "bg-muted shadow-[inset_3px_0_0_var(--foreground)]"
                          )}
                        >
                          <span className="text-sm leading-snug font-medium text-pretty">{issue.title}</span>
                          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-mono">{issueName(issue)}</span>
                            {ago(issue.updatedAt, now) && <span>{ago(issue.updatedAt, now)}</span>}
                            {issue.labels.slice(0, 3).map((label) => (
                              <Label key={label}>{label}</Label>
                            ))}
                            {lane && <Label tone="ready">lane {lane.task}</Label>}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
        </section>
        <section aria-label="Picked issue" className="min-w-0 lg:sticky lg:top-6">
          {open ? (
            <IssueDetail key={open} issueKey={open} />
          ) : (
            <div className="rounded-lg border border-dashed p-6 text-sm text-pretty text-muted-foreground">
              Pick an issue to read it here. Making a lane for it names the lane and branch after the issue, and the lane&apos;s Agent tab then has the prompt for
              your agent.
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
