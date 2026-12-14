"use client"

// Open pull requests to review: the list, the picked one, and a read-only review prompt for an agent.
import { ExternalLinkIcon, GitPullRequestArrowIcon, Loader2Icon } from "lucide-react"
import { motion } from "motion/react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { AgentOption, queueAgent } from "@/components/lanes/auto-start"
import { ago, sendCommand, useNow } from "@/components/lanes/bits"
import { CheckoutChoice, preferredCheckout } from "@/components/lanes/checkout-choice"
import { GithubText, Label, PromptButton, SearchBox, Segmented, readJson, useJson } from "@/components/lanes/filters"
import { PasteLink, REPO_OPTIONS, refFromKey } from "@/components/lanes/issues-view"
import { PageHeader, SchedulerChoice } from "@/components/lanes/lane-parts"
import { StartAgent } from "@/components/lanes/launch"
import { FAST_EASE, GlowCard } from "@/components/lanes/motion-primitives"
import { useLaneState } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { HoverEffectGroup, HoverEffectItem } from "@/components/ui/card-hover-effect"
import { DottedGlowBackground } from "@/components/ui/dotted-glow-background"
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { GITHUB_REPOS, REPO_NAMES, type Lane, type Pull, type PullFilter, type PullSummary, type RepoKey, issueName, reviewDraft, reviewPrompt, taskError } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

const FILTERS: { value: PullFilter; label: string }[] = [
  { value: "review", label: "Asks for my review" },
  { value: "mine", label: "Mine" },
  { value: "all", label: "All open" },
]

function decision(pull: PullSummary) {
  if (pull.draft) return <Label>draft</Label>
  if (pull.reviewDecision === "APPROVED") return <Label tone="ready">approved</Label>
  if (pull.reviewDecision === "CHANGES_REQUESTED") return <Label tone="problem">changes asked</Label>
  return null
}

/** The lane that has this pull request checked out for review, if there is one. */
const reviewLane = (lanes: Lane[], ref: { repo: RepoKey; number: number }) => lanes.find((lane) => lane.issue?.pr && lane.issue.repo === ref.repo && lane.issue.number === ref.number)

/** Makes the review lane (the pull request's head, read-only) and goes to it. */
function ReviewInLane({ pull }: { pull: Pull }) {
  const state = useLaneState()
  const router = useRouter()
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [thenAgent, setThenAgent] = React.useState(true)
  const [noScheduler, setNoScheduler] = React.useState(false)
  const [checkout, setCheckout] = React.useState(() => preferredCheckout(state.checkoutFlag))
  const draft = reviewDraft(pull)
  const blocked = !state.toolFound
    ? "The lane tool was not found."
    : !state.prFlag
      ? "This copy of semoss-env cannot check out pull requests yet. Update the lanes clone (git pull) and reload this page."
      : !state.setup.runtimeBase
        ? "Make the runtime base on the Setup page first."
        : taskError(draft.task, state.lanes.map((lane) => lane.task))

  async function make() {
    setBusy(true)
    setProblem(null)
    const failed = await sendCommand({
      action: "new",
      task: draft.task,
      mode: draft.mode,
      checkout,
      repos: [pull.repo],
      from: "origin/dev",
      fetch: true,
      noScheduler,
      pr: { repo: pull.repo, number: pull.number },
      issue: { repo: pull.repo, number: pull.number, title: pull.title, pr: true },
    })
    setBusy(false)
    if (failed) return setProblem(failed)
    if (thenAgent) queueAgent(draft.task)
    router.push(`/lanes/${draft.task}`)
  }

  return (
    <>
      <CheckoutChoice value={checkout} onChange={setCheckout} />
      {state.syncConfigFlag && draft.mode === "full" && <SchedulerChoice checked={noScheduler} onChange={setNoScheduler} />}
      <HoverBorderGradient type="button" disabled={busy || Boolean(blocked)} onClick={make} title={blocked || undefined}>
        {busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <GitPullRequestArrowIcon aria-hidden />}
        {busy ? "Starting" : "Review in a lane"}
      </HoverBorderGradient>
      <div className="basis-full empty:hidden">
        <AgentOption checked={thenAgent} onChange={setThenAgent} />
      </div>
      {problem && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}

function PullDetail({ pullKey }: { pullKey: string }) {
  const state = useLaneState()
  const now = useNow()
  const ref = refFromKey(pullKey)
  const { data: pull, error, loading } = useJson<Pull>(ref ? `/api/pulls/${ref.repo}/${ref.number}` : null)

  if (!ref) return <p className="text-sm text-muted-foreground">That is not a pull request of these repos.</p>
  if (loading) {
    return (
      <div role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5 text-sm">
        <LoaderOne />
        <LoaderFive text={`Reading ${issueName(ref)} from GitHub...`} />
      </div>
    )
  }
  if (error || !pull) return <p role="alert" className="text-sm text-destructive">Could not read {issueName(ref)}. {error}</p>
  // a lane that already has this branch checked out can be used to try the change
  const made = reviewLane(state.lanes, pull)
  const lane = state.lanes.find((other) =>
    other !== made && !other.issue?.pr && other.repos.some((repo) => repo.name === REPO_NAMES[pull.repo] && repo.branch === pull.head && repo.role !== "main")
  )
  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, ease: FAST_EASE }}
      aria-labelledby="pull-title"
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-2">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <span className="font-mono text-[13px]">{issueName(pull)}</span>
          <span>by {pull.author}</span>
          {ago(pull.updatedAt, now) && <span>changed {ago(pull.updatedAt, now)}</span>}
        </p>
        <h2 id="pull-title" className="text-xl leading-snug font-bold text-pretty">
          {pull.title}
        </h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
          <span className="font-mono text-[13px]">
            {pull.head} <span className="text-muted-foreground">into</span> {pull.base}
          </span>
          <span className="font-mono text-[13px] tabular-nums">
            <span className="text-ready">+{pull.additions}</span> <span className="text-destructive">-{pull.deletions}</span>
          </span>
          <span className="text-muted-foreground">
            {pull.changedFiles} file{pull.changedFiles === 1 ? "" : "s"}
          </span>
          {decision(pull)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {made ? (
          <Button nativeButton={false} render={<Link href={`/lanes/${made.task}?tab=agent`} />}>
            Open lane {made.task}
          </Button>
        ) : (
          <ReviewInLane pull={pull} />
        )}
        <PromptButton
          variant="outline"
          title="Copies a read-only review task for your agent, with this pull request's description, read from GitHub now"
          build={() => readJson<Pull>(`/api/pulls/${pull.repo}/${pull.number}`).then((found) => reviewPrompt(found))}
        >
          Copy review prompt
        </PromptButton>
        <Button variant="outline" nativeButton={false} render={<a href={`${pull.url}/files`} target="_blank" rel="noreferrer" />}>
          Files on GitHub
          <ExternalLinkIcon data-icon="inline-end" />
        </Button>
        {lane && (
          <Button variant="outline" nativeButton={false} render={<Link href={`/lanes/${lane.task}`} />}>
            Lane {lane.task} uses this branch name
          </Button>
        )}
      </div>
      {made?.instructions && (
        <StartAgent task={made.task} build={() => Promise.resolve(reviewPrompt(pull, made.instructions!))}>
          Start review agent
        </StartAgent>
      )}
      <p className="text-sm text-pretty text-muted-foreground">
        Review in a lane checks this pull request out into its own lane (read-only, and it starts so you can try it), then your agent can run it. The prompt asks
        for findings only: no edits, no approval, no comments.
      </p>
      <GlowCard variant="lanes">
        <GithubText text={pull.body} className="p-4" />
      </GlowCard>
    </motion.article>
  )
}

export function ReviewsView() {
  const state = useLaneState()
  const router = useRouter()
  const params = useSearchParams()
  const now = useNow()
  const [filter, setFilter] = React.useState<PullFilter>("review")
  const [repo, setRepo] = React.useState<RepoKey | "all">("all")
  const [search, setSearch] = React.useState("")
  const open = params.get("open")
  const query = new URLSearchParams({ repo, filter, q: search })
  const { data, error, loading } = useJson<{ pulls: PullSummary[]; errors: string[] }>(`/api/pulls?${query}`)
  const pick = (key: string) => router.replace(`/reviews?open=${key}`, { scroll: false })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Reviews" actions={<PasteLink onPull={pick} onIssue={(key) => router.push(`/issues?open=${key}`)} />}>
        Open pull requests of {Object.values(GITHUB_REPOS).join(", ")}. Pick one to read it and hand a read-only review to your agent.
      </PageHeader>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Segmented label="Which pull requests" options={FILTERS} value={filter} onChange={setFilter} />
        <Segmented label="Repo" options={REPO_OPTIONS} value={repo} onChange={setRepo} />
        <SearchBox label="Search pull requests" onSearch={setSearch} className="min-w-56 flex-1 basis-56 sm:max-w-sm" />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section aria-label="Open pull requests" className="min-w-0">
          {loading ? (
            <div role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5 text-sm">
              <LoaderOne />
              <LoaderFive text="Reading pull requests from GitHub..." />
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
              {data.pulls.length === 0 ? (
                <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                  {filter === "review" ? "Nobody is waiting on your review right now. Pick All open to see the rest." : "No open pull requests match."}
                </p>
              ) : (
                <HoverEffectGroup
                  as="ul"
                  className="flex flex-col overflow-hidden rounded-xl border bg-card"
                  highlightClassName="rounded-none bg-muted/65 dark:bg-muted/45"
                >
                  {data.pulls.map((pull) => {
                    const key = `${pull.repo}-${pull.number}`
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
                              layoutId="picked-pull-indicator"
                              transition={{ type: "spring", stiffness: 480, damping: 36 }}
                              className="absolute inset-y-1.5 left-0 w-0.75 rounded-r-full bg-centerline"
                            />
                          )}
                          <span className="text-sm leading-snug font-medium text-pretty">{pull.title}</span>
                          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                            <span className="font-mono">{issueName(pull)}</span>
                            <span>{pull.author}</span>
                            {ago(pull.updatedAt, now) && <span>{ago(pull.updatedAt, now)}</span>}
                            {decision(pull)}
                            {reviewLane(state.lanes, pull) && <Label tone="ready">lane {reviewLane(state.lanes, pull)!.task}</Label>}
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
        <section aria-label="Picked pull request" className="min-w-0 lg:sticky lg:top-6">
          {open ? (
            <PullDetail key={open} pullKey={open} />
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
              <p className="relative z-10">Pick a pull request to read it here and copy a review prompt for your agent.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
