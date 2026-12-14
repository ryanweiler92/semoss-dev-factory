"use client"

// One lane's own page: its state and controls on top, then tabs for what it is, its agent, its changes against dev, its logs and its last command.
import { ArrowLeftIcon, ChevronRightIcon, ExternalLinkIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { Command, CopyButton, LaneLine, ago, useNow } from "@/components/lanes/bits"
import { PromptButton, readJson, useJson } from "@/components/lanes/filters"
import { JobPanel } from "@/components/lanes/job-output"
import { LaneChanges } from "@/components/lanes/lane-changes"
import { LaneControls } from "@/components/lanes/lane-controls"
import { LaneLogs } from "@/components/lanes/lane-logs"
import { IssueLine, LaneMark, RepoRow, VERBS, Warning, laneStatus, markText } from "@/components/lanes/lane-parts"
import { StartAgent } from "@/components/lanes/launch"
import { ExpandCollapse, GlowCard, StatusBeacon } from "@/components/lanes/motion-primitives"
import { useLaneState } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { HoverEffectGroup, HoverEffectItem } from "@/components/ui/card-hover-effect"
import { MovingBorderContainer } from "@/components/ui/moving-border"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { type Issue, type Lane, type Pull, agentInstructions, issuePrompt, reviewPrompt } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

const TABS = ["overview", "agent", "changes", "logs", "activity"] as const
type Tab = (typeof TABS)[number]

function Back() {
  return (
    <Link href="/" className="group/back inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeftIcon aria-hidden className="size-4 transition-transform duration-150 group-hover/back:-translate-x-0.5" />
      Board
    </Link>
  )
}

function Overview({ lane, cli }: { lane: Lane; cli: string }) {
  const now = useNow()
  const full = lane.mode === "full"
  const { tone } = laneStatus(lane)
  const glowVariant = tone === "ready" ? "ready" : tone === "busy" ? "busy" : tone === "problem" ? "problem" : "lanes"

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-labelledby="code-title" className="flex flex-col gap-3">
        <h2 id="code-title" className="text-sm font-semibold">
          Code and data
        </h2>
        <GlowCard variant={glowVariant}>
          <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 p-4 text-sm">
            {lane.repos.some((repo) => repo.role === "branch" || repo.role === "build-copy") && (
              <>
                <dt className="text-muted-foreground">Git checkout</dt>
                <dd>{lane.checkout === "clone" ? "Full clone" : "Worktree"}</dd>
              </>
            )}
            {lane.repos
              // a UI-only lane lists the main Semoss and Monolith checkouts, which it never touches
              .filter((repo) => repo.role !== "main" || repo.name === "SemossWeb")
              .map((repo) => (
                <RepoRow key={repo.name} repo={repo} />
              ))}
            {full && lane.db && (
              <>
                <dt className="text-muted-foreground">Database</dt>
                <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-mono text-[13px] wrap-anywhere">{lane.db}</span>
                  {lane.dbShared ? (
                    <Warning>the main server&apos;s own database</Warning>
                  ) : lane.sharedSchemas?.length ? (
                    <Warning>shares {lane.sharedSchemas.join(", ")} with main</Warning>
                  ) : (
                    <span>its own copy</span>
                  )}
                </dd>
                <dt className="text-muted-foreground">Server</dt>
                <dd className="flex flex-wrap gap-x-3 gap-y-1">
                  <span>{lane.redis ? "own Redis" : "no Redis"}</span>
                  {lane.scheduler ? <Warning>scheduler enabled</Warning> : <span>scheduler disabled</span>}
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">Folder</dt>
            <dd className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-[13px]" title={lane.dir}>
                {lane.dir.replace(/^\/Users\/[^/]+/, "~")}
              </span>
              <CopyButton className="-my-1" text={lane.dir} label="Copy the path of this lane's folder" />
            </dd>
            {ago(lane.createdAt, now) && (
              <>
                <dt className="text-muted-foreground">Made</dt>
                <dd>{ago(lane.createdAt, now)}</dd>
              </>
            )}
          </dl>
        </GlowCard>
        {(lane.servesMainWeb || !full) && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-pretty">
              {full
                ? "This lane has its own SemossWeb folder but no build of it yet, so its pages show the main server's UI. To see your UI changes there, choose Build UI in the ... menu above. For live reload while you edit, run its dev server in a terminal:"
                : "To see this lane's UI, run its dev server in a terminal:"}
            </p>
            <Command text={`${cli} ui ${lane.task} --package collaboration`} />
          </div>
        )}
      </section>
      <section aria-labelledby="open-title" className="flex flex-col gap-3">
        <h2 id="open-title" className="text-sm font-semibold">
          Open
        </h2>
        {lane.links.length ? (
          <HoverEffectGroup className="-m-1 flex flex-col gap-1">
            {lane.links.map((link) => (
              <HoverEffectItem key={link.label} id={link.label} className="rounded-lg p-1" highlightClassName="rounded-lg bg-muted/75">
                <Button
                  variant="outline"
                  className="w-full justify-between bg-card"
                  nativeButton={false}
                  render={<a href={link.url} target="_blank" rel="noreferrer" aria-label={`${link.label} of ${lane.task}, opens in a new tab`} />}
                >
                  {link.label}
                  <ExternalLinkIcon data-icon="inline-end" />
                </Button>
              </HoverEffectItem>
            ))}
          </HoverEffectGroup>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-pretty text-muted-foreground">
            {full ? "Its pages are listed here while the lane is running." : "A UI-only lane has no server of its own."}
          </p>
        )}
      </section>
    </div>
  )
}

/** The agents started in this lane from the Start agent button, newest first. */
function AgentRuns({ task }: { task: string }) {
  const now = useNow()
  const { data } = useJson<{ runs: { at: string; note: string }[] }>(`/api/launch?task=${task}`)
  return (
    <section aria-labelledby="runs-title" className="flex flex-col gap-2">
      <h2 id="runs-title" className="text-sm font-semibold">
        Agents started here
      </h2>
      {!data ? null : data.runs.length === 0 ? (
        <p className="text-sm text-muted-foreground">None yet. Start agent on the Agent tab opens one and is listed here.</p>
      ) : (
        <GlowCard variant="lanes">
          <HoverEffectGroup as="ul" className="flex flex-col divide-y text-sm" highlightClassName="rounded-none bg-muted/65">
            {data.runs.map((run) => (
              <HoverEffectItem key={run.at} id={run.at} as="li">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2.5">
                  <span className="w-24 shrink-0 text-muted-foreground tabular-nums">{ago(run.at, now) || "just now"}</span>
                  <span className="min-w-0 text-pretty">{run.note}</span>
                </div>
              </HoverEffectItem>
            ))}
          </HoverEffectGroup>
        </GlowCard>
      )}
    </section>
  )
}

function Agent({ lane, cli }: { lane: Lane; cli: string }) {
  const text = agentInstructions(lane, cli)
  const issue = lane.issue
  const [showInstructions, setShowInstructions] = React.useState(false)

  return (
    <div className="flex flex-col gap-5">
      <div className="flex max-w-[72ch] flex-col gap-2 text-sm text-pretty">
        <p>
          Start your agent here, or copy a prompt for one you already have open. The one-line version sends it to this lane&apos;s instruction file, which this
          page rewrites whenever the lane changes, so the agent always reads the current port and folders.
        </p>
      </div>
      {lane.instructions && (
        <StartAgent
          task={lane.task}
          build={() =>
            issue?.pr
              ? readJson<Pull>(`/api/pulls/${issue.repo}/${issue.number}`).then((found) => reviewPrompt(found, lane.instructions!))
              : issue
                ? readJson<Issue>(`/api/issues/${issue.repo}/${issue.number}`).then((found) => issuePrompt(found, lane.task, lane.instructions!))
                : Promise.resolve(`Work in lane "${lane.task}". First read ${lane.instructions} and follow it, then ask me what to do.`)
          }
        >
          {issue?.pr ? "Start review agent" : issue ? "Start agent on this issue" : "Start agent in this lane"}
        </StartAgent>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {lane.instructions ? (
          <>
            {issue && (
              <PromptButton
                variant="outline"
                title={issue.pr ? "Copies a read-only review task for this pull request, read from GitHub now" : "Copies the lane, the steps, and the issue with its comments, read from GitHub now"}
                build={() =>
                  issue.pr
                    ? readJson<Pull>(`/api/pulls/${issue.repo}/${issue.number}`).then((found) => reviewPrompt(found, lane.instructions!))
                    : readJson<Issue>(`/api/issues/${issue.repo}/${issue.number}`).then((found) => issuePrompt(found, lane.task, lane.instructions!))
                }
              >
                {issue.pr ? "Copy review prompt" : "Copy issue prompt"}
              </PromptButton>
            )}
            <CopyButton text={`Work in lane "${lane.task}". First read ${lane.instructions} and follow it.`} label="Copy one line that sends an agent to this lane">
              Copy one-line instruction
            </CopyButton>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">This lane has no instruction file yet. It gets one once it is fully made.</p>
        )}
      </div>
      <div className="flex flex-col gap-2 text-sm">
        <button
          type="button"
          aria-expanded={showInstructions}
          onClick={() => setShowInstructions((prev) => !prev)}
          className="inline-flex w-fit cursor-pointer flex-wrap items-center gap-x-2 rounded-md font-semibold transition-colors hover:text-foreground/80"
        >
          <ChevronRightIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform duration-150", showInstructions && "rotate-90")} />
          <span>What the agent reads</span>
          {lane.instructions && <span className="font-mono text-xs font-normal text-muted-foreground">{lane.instructions.replace(/^\/Users\/[^/]+/, "~")}</span>}
        </button>
        <ExpandCollapse open={showInstructions}>
          <pre className="mt-1 max-h-[32rem] overflow-auto rounded-lg border bg-muted px-4 py-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
            {text}
          </pre>
        </ExpandCollapse>
      </div>
    </div>
  )
}

export function LaneView({ task }: { task: string }) {
  const state = useLaneState()
  const router = useRouter()
  const params = useSearchParams()
  const lane = state.lanes.find((other) => other.task === task)
  const asked = params.get("tab") as Tab | null
  const hasServer = lane?.mode === "full" && lane.state !== "unfinished"
  const tab: Tab = asked && TABS.includes(asked) && (asked !== "logs" || hasServer) ? asked : "overview"

  if (!lane) {
    const job = state.strayJobs.find((other) => other.lane === task)
    const jobRunning = job?.status === "running"
    return (
      <div className="flex flex-col gap-6">
        <Back />
        <header className="flex items-center gap-3">
          <LaneMark tone={jobRunning ? "busy" : "problem"}>new</LaneMark>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{task}</h1>
            <p className="text-sm text-muted-foreground">
              {jobRunning ? `${VERBS[job.action] ?? "Working"}... The lane appears here as soon as its folder exists.` : job ? "This lane was not created." : "There is no lane with this name."}
            </p>
          </div>
        </header>
        {job ? (
          jobRunning ? (
            <MovingBorderContainer
              borderRadius="0.75rem"
              duration={2800}
              containerClassName="w-full"
              borderClassName="size-32 bg-[radial-gradient(var(--busy)_35%,transparent_65%)] opacity-90"
              className="block w-full border border-busy/35 bg-card"
            >
              <LaneLine busy />
              <JobPanel key={job.id} job={job} />
            </MovingBorderContainer>
          ) : (
            <GlowCard variant="problem">
              <JobPanel key={job.id} job={job}>
                {job.action === "new" && (
                  <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/new?retry=${task}`} />}>
                    Edit and try again
                  </Button>
                )}
              </JobPanel>
            </GlowCard>
          )
        ) : (
          <Button className="w-fit" nativeButton={false} render={<Link href="/" />}>
            Back to the board
          </Button>
        )}
      </div>
    )
  }

  const { tone, word, detail } = laneStatus(lane)
  const busy = lane.job?.status === "running"
  return (
    <div className="flex flex-col gap-6">
      <Back />
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-start gap-3.5">
          <LaneMark tone={tone}>{markText(lane)}</LaneMark>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="truncate text-2xl leading-tight font-bold tracking-tight">{lane.task}</h1>
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{word}</span>
              {detail && <span>{detail}</span>}
            </p>
            {lane.issue && <IssueLine issue={lane.issue} className="mt-1" />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LaneControls lane={lane} />
        </div>
      </header>
      {(busy || lane.state === "starting") && <LaneLine busy />}

      <Tabs value={tab} onValueChange={(value) => router.replace(`/lanes/${task}?tab=${value}`, { scroll: false })}>
        <TabsList>
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="agent">Agent</TabsTab>
          <TabsTab value="changes">Changes</TabsTab>
          {hasServer && <TabsTab value="logs">Logs</TabsTab>}
          <TabsTab value="activity">
            Activity
            {busy && <StatusBeacon tone="busy" className="size-2" />}
          </TabsTab>
        </TabsList>
        <TabsPanel value="overview">
          <Overview lane={lane} cli={state.cli} />
        </TabsPanel>
        <TabsPanel value="agent">
          <Agent lane={lane} cli={state.cli} />
        </TabsPanel>
        <TabsPanel value="changes">
          <LaneChanges lane={lane} />
        </TabsPanel>
        {hasServer && (
          <TabsPanel value="logs">
            <LaneLogs lane={lane} />
          </TabsPanel>
        )}
        <TabsPanel value="activity">
          <div className="flex flex-col gap-6">
            <AgentRuns task={lane.task} />
            <section aria-labelledby="command-title" className="flex flex-col gap-2">
              <h2 id="command-title" className="text-sm font-semibold">
                Last command
              </h2>
              {lane.job ? (
                <GlowCard variant={lane.job.status === "running" ? "busy" : lane.job.status === "done" ? "ready" : "problem"}>
                  <JobPanel key={lane.job.id} job={lane.job} />
                </GlowCard>
              ) : (
                <p className="text-sm text-muted-foreground">Start, Stop, Reload and the other lane buttons show their output here. None has been used for this lane yet.</p>
              )}
            </section>
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  )
}
