"use client"

// Open issues of the three repos: a list on the left, the picked issue on the right, and a way to make a lane for it.
import { ExternalLinkIcon } from "lucide-react"
import { motion } from "motion/react"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { ago, useNow } from "@/components/lanes/bits"
import { GithubText, Label, SearchBox, Segmented, useJson } from "@/components/lanes/filters"
import { PageHeader } from "@/components/lanes/lane-parts"
import { FAST_EASE, GlowCard } from "@/components/lanes/motion-primitives"
import { useLaneState } from "@/components/lanes/provider"
import { WorkOnIssue } from "@/components/lanes/work-on-issue"
import { Button } from "@/components/ui/button"
import { HoverEffectGroup, HoverEffectItem } from "@/components/ui/card-hover-effect"
import { Checkbox } from "@/components/ui/checkbox"
import { DottedGlowBackground } from "@/components/ui/dotted-glow-background"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { PlaceholdersAndVanishInput } from "@/components/ui/placeholders-and-vanish-input"
import { GITHUB_REPOS, type Issue, type IssueSummary, REPO_KEYS, type RepoKey, issueName, parseIssueRef } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

export const REPO_OPTIONS: { value: RepoKey | "all"; label: string }[] = [
  { value: "all", label: "All repos" },
  ...REPO_KEYS.map((key) => ({ value: key, label: GITHUB_REPOS[key].split("/")[1] })),
]

const PASTE_PLACEHOLDERS = [
  "Paste an issue or pull request link",
  "SEMOSS/Semoss#3431",
  "https://github.com/SEMOSS/SemossWeb/pull/812",
  "SEMOSS/Monolith#905",
]

/** "semoss-3431" in the URL; null when it is not one. */
export function refFromKey(key: string | null): { repo: RepoKey; number: number } | null {
  const match = key?.match(/^(semoss|monolith|web)-(\d{1,7})$/)
  return match ? { repo: match[1] as RepoKey, number: Number(match[2]) } : null
}
export const keyOf = (ref: { repo: RepoKey; number: number }) => `${ref.repo}-${ref.number}`

/** Paste a link using Aceternity's PlaceholdersAndVanishInput: an issue opens here, a PR opens in Reviews. */
export function PasteLink({ onIssue, onPull }: { onIssue: (key: string) => void; onPull: (key: string) => void }) {
  const [problem, setProblem] = React.useState<string | null>(null)
  return (
    <div className="flex flex-col gap-1">
      <PlaceholdersAndVanishInput
        ariaLabel="GitHub link"
        submitLabel="Open GitHub link"
        placeholders={PASTE_PLACEHOLDERS}
        invalid={Boolean(problem)}
        className="w-[min(28rem,76vw)]"
        onChange={() => {
          if (problem) setProblem(null)
        }}
        onSubmit={(text) => {
          const ref = parseIssueRef(text)
          if ("error" in ref) {
            setProblem(ref.error)
            return false
          }
          setProblem(null)
          ;(ref.kind === "pull" ? onPull : onIssue)(keyOf(ref))
          return true
        }}
      />
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  )
}

function IssueDetail({ issueKey }: { issueKey: string }) {
  const now = useNow()
  const ref = refFromKey(issueKey)
  const { data: issue, error, loading } = useJson<Issue>(ref ? `/api/issues/${ref.repo}/${ref.number}` : null)

  if (!ref) return <p className="text-sm text-muted-foreground">That is not an issue of these repos.</p>
  if (loading) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5 text-sm">
        <LoaderOne />
        <LoaderFive text={`Reading ${issueName(ref)} from GitHub...`} />
      </div>
    )
  }
  if (error || !issue) return <p role="alert" className="text-sm text-destructive">Could not read {issueName(ref)}. {error}</p>
  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: FAST_EASE }}
      aria-labelledby="issue-title"
      className="flex flex-col gap-4"
    >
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
      <WorkOnIssue issue={issue} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" nativeButton={false} render={<a href={issue.url} target="_blank" rel="noreferrer" />}>
          Open on GitHub
          <ExternalLinkIcon data-icon="inline-end" />
        </Button>
      </div>
      <GlowCard variant="lanes">
        <GithubText text={issue.body} className="p-4" />
      </GlowCard>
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
    </motion.article>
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
  const laneFor = (issue: IssueSummary) => state.lanes.find((lane) => lane.issue?.repo === issue.repo && lane.issue.number === issue.number && !lane.issue.pr)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Issues" actions={<PasteLink onIssue={pick} onPull={(key) => router.push(`/reviews?open=${key}`)} />}>
        Open issues of {Object.values(GITHUB_REPOS).join(", ")}, read with your own gh login. Pick one to read it and make a lane for it.
      </PageHeader>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented label="Repo" options={REPO_OPTIONS} value={repo} onChange={setRepo} />
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={mine} onCheckedChange={setMine} />
          Assigned to me
        </label>
        <SearchBox label="Search issues" onSearch={setSearch} className="min-w-56 flex-1 basis-56 sm:max-w-sm" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section aria-label="Open issues" className="min-w-0">
          {loading ? (
            <div role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5 text-sm">
              <LoaderOne />
              <LoaderFive text="Reading issues from GitHub..." />
            </div>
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
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  {mine ? "No open issues assigned to you match. Untick Assigned to me to see everyone's." : "No open issues match."}
                </p>
              ) : (
                <HoverEffectGroup
                  as="ul"
                  className="flex flex-col overflow-hidden rounded-xl border bg-card"
                  highlightClassName="rounded-none bg-muted/65 dark:bg-muted/45"
                >
                  {data.issues.map((issue) => {
                    const key = `${issue.repo}-${issue.number}`
                    const lane = laneFor(issue)
                    const active = open === key
                    return (
                      <HoverEffectItem key={key} id={key} as="li" className="border-b last:border-b-0">
                        <button
                          type="button"
                          aria-current={active ? "true" : undefined}
                          onClick={() => pick(key)}
                          className={cn(
                            "relative flex w-full cursor-pointer flex-col gap-1 px-3.5 py-2.5 text-left transition-colors focus-visible:-outline-offset-2",
                            active && "bg-muted/85"
                          )}
                        >
                          {active && (
                            <motion.span
                              aria-hidden
                              layoutId="picked-issue-indicator"
                              transition={{ type: "spring", stiffness: 480, damping: 36 }}
                              className="absolute inset-y-1.5 left-0 w-0.75 rounded-r-full bg-centerline"
                            />
                          )}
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
                      </HoverEffectItem>
                    )
                  })}
                </HoverEffectGroup>
              )}
            </>
          )}
        </section>
        <section aria-label="Picked issue" className="min-w-0 lg:sticky lg:top-6">
          {open ? (
            <IssueDetail key={open} issueKey={open} />
          ) : (
            <div className="relative overflow-hidden rounded-xl border border-dashed p-6 text-sm text-pretty text-muted-foreground">
              <DottedGlowBackground
                gap={18}
                radius={1}
                color="rgba(120, 120, 130, 0.18)"
                darkColor="rgba(220, 220, 230, 0.14)"
                glowColor="rgba(218, 175, 45, 0.45)"
                opacity={0.35}
                speedScale={0.5}
              />
              <p className="relative z-10">
                Pick an issue to read it here. Making a lane for it names the lane and branch after the issue, and the lane&apos;s Agent tab then has the prompt for
                your agent.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
