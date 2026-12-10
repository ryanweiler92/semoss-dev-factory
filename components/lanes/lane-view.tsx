"use client"

// One lane's own page: its state and controls on top, then tabs for what it is, its agent, its logs and its last command.
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { Command, CopyButton, LaneLine, ago, useNow } from "@/components/lanes/bits"
import { PromptButton, readJson, useJson } from "@/components/lanes/filters"
import { JobPanel } from "@/components/lanes/job-output"
import { StartAgent } from "@/components/lanes/launch"
import { LaneControls } from "@/components/lanes/lane-controls"
import { LaneLogs } from "@/components/lanes/lane-logs"
import { IssueLine, LaneMark, RepoRow, VERBS, Warning, laneStatus, markText } from "@/components/lanes/lane-parts"
import { useLaneState } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { type Issue, type Lane, type Pull, agentInstructions, issuePrompt, reviewPrompt } from "@/lib/lanes/logic"

const TABS = ["overview", "agent", "logs", "activity"] as const
type Tab = (typeof TABS)[number]

function Back() {
  return (
    <Link href="/" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeftIcon aria-hidden className="size-4" />
      Board
    </Link>
  )
}

function Overview({ lane, cli }: { lane: Lane; cli: string }) {
  const now = useNow()
  const full = lane.mode === "full"
  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-labelledby="code-title" className="flex flex-col gap-3">
        <h2 id="code-title" className="text-sm font-semibold">
          Code and data
        </h2>
        <dl className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 rounded-lg border bg-card p-4 text-sm">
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
                {lane.dbShared ? <Warning>the main server&apos;s own database</Warning> : <span>its own copy</span>}
              </dd>
              <dt className="text-muted-foreground">Server</dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-1">
                <span>{lane.redis ? "own Redis" : "no Redis"}</span>
                {lane.scheduler ? <Warning>runs scheduled jobs</Warning> : <span>scheduled jobs off</span>}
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
        {(lane.servesMainWeb || !full) && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-pretty">
              {full
                ? "This lane has its own SemossWeb folder but no build of it yet, so its pages show the main server's UI. To see your UI changes, run its dev server in a terminal:"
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
          <div className="flex flex-col gap-1.5">
            {lane.links.map((link) => (
              <Button
                key={link.label}
                variant="outline"
                className="justify-between"
                nativeButton={false}
                render={<a href={link.url} target="_blank" rel="noreferrer" aria-label={`${link.label} of ${lane.task}, opens in a new tab`} />}
              >
                {link.label}
                <ExternalLinkIcon data-icon="inline-end" />
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-pretty text-muted-foreground">{full ? "Its pages are listed here while the lane is running." : "A UI-only lane has no server of its own."}</p>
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
        <ul className="flex flex-col divide-y overflow-hidden rounded-lg border bg-card text-sm">
          {data.runs.map((run) => (
            <li key={run.at} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3.5 py-2">
              <span className="w-24 shrink-0 text-muted-foreground tabular-nums">{ago(run.at, now) || "just now"}</span>
              <span className="min-w-0 text-pretty">{run.note}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Agent({ lane, cli }: { lane: Lane; cli: string }) {
  const text = agentInstructions(lane, cli)
  const issue = lane.issue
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
      <details className="flex flex-col gap-2 text-sm">
        <summary className="flex w-fit cursor-pointer flex-wrap items-baseline gap-x-3 rounded-md font-semibold marker:text-muted-foreground">
          What the agent reads
          {lane.instructions && <span className="font-mono text-xs font-normal text-muted-foreground">{lane.instructions.replace(/^\/Users\/[^/]+/, "~")}</span>}
        </summary>
        <pre className="mt-2 max-h-[32rem] overflow-auto rounded-md bg-muted px-4 py-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">{text}</pre>
      </details>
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
    return (
      <div className="flex flex-col gap-6">
        <Back />
        <header className="flex items-center gap-3">
          <LaneMark tone={job?.status === "running" ? "busy" : "problem"}>new</LaneMark>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{task}</h1>
            <p className="text-sm text-muted-foreground">
              {job?.status === "running" ? `${VERBS[job.action] ?? "Working"}... The lane appears here as soon as its folder exists.` : job ? "This lane was not created." : "There is no lane with this name."}
            </p>
          </div>
        </header>
        {job ? (
          <div className="rounded-lg border bg-card">
            {job.status === "running" && <LaneLine busy />}
            <JobPanel key={job.id} job={job}>
              {job.status !== "running" && job.action === "new" && (
                <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/new?retry=${task}`} />}>
                  Edit and try again
                </Button>
              )}
            </JobPanel>
          </div>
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
            <p className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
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
          {hasServer && <TabsTab value="logs">Logs</TabsTab>}
          <TabsTab value="activity">
            Activity
            {busy && <span aria-label="running" className="size-2 rounded-full bg-busy" />}
          </TabsTab>
        </TabsList>
        <TabsPanel value="overview">
          <Overview lane={lane} cli={state.cli} />
        </TabsPanel>
        <TabsPanel value="agent">
          <Agent lane={lane} cli={state.cli} />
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
                <div className="rounded-lg border bg-card">
                  <JobPanel key={lane.job.id} job={lane.job} />
                </div>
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
