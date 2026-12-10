"use client"

// One panel for an issue: make its lane and start the agent in one click, or, once the lane exists, start or reopen the agent.
import { PlayIcon, SlidersHorizontalIcon } from "lucide-react"
import Link from "next/link"
import * as React from "react"

import { AgentOption, queueAgent } from "@/components/lanes/auto-start"
import { LaneLine, sendCommand } from "@/components/lanes/bits"
import { StartAgent } from "@/components/lanes/launch"
import { laneStatus } from "@/components/lanes/lane-parts"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { type Issue, issueDraft, issuePrompt, taskError } from "@/lib/lanes/logic"

export function WorkOnIssue({ issue }: { issue: Issue }) {
  const state = useLaneState()
  const { refresh } = useLanes()
  const [thenAgent, setThenAgent] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const key = `${issue.repo}-${issue.number}`
  const draft = issueDraft(issue)
  const lane = state.lanes.find((other) => other.issue?.repo === issue.repo && other.issue.number === issue.number && !other.issue.pr)
  const canCreate = state.toolFound && Boolean(state.setup.runtimeBase)
  const blocked = !canCreate ? "Lanes cannot be made yet. Finish Setup first." : taskError(draft.task, state.lanes.map((other) => other.task))

  async function make() {
    setBusy(true)
    setProblem(null)
    const failed = await sendCommand({
      action: "new",
      task: draft.task,
      mode: "full",
      repos: [issue.repo],
      branch: state.branchFlag ? draft.branch : "",
      from: "origin/dev",
      fetch: true,
      redis: true,
      issue: { repo: issue.repo, number: issue.number, title: issue.title },
      start: true,
    })
    setBusy(false)
    if (failed) return setProblem(failed)
    if (thenAgent) queueAgent(draft.task)
    refresh()
  }

  if (lane) {
    const status = laneStatus(lane)
    const building = lane.job?.status === "running"
    return (
      <section aria-label="Work on this issue" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Link href={`/lanes/${lane.task}`} className="font-mono text-[13px] font-semibold underline underline-offset-2">
            {lane.task}
          </Link>
          <span className="text-muted-foreground">{building ? "Making the lane. Your agent starts when it is ready." : status.word}</span>
        </p>
        {building && <LaneLine busy />}
        {lane.instructions && !building && (
          <StartAgent task={lane.task} build={() => Promise.resolve(issuePrompt(issue, lane.task, lane.instructions!))}>
            Start agent on this issue
          </StartAgent>
        )}
        <Button variant="outline" size="sm" className="w-fit" nativeButton={false} render={<Link href={`/lanes/${lane.task}?tab=agent`} />}>
          Open lane
        </Button>
      </section>
    )
  }

  return (
    <section aria-label="Work on this issue" className="flex flex-col gap-3 rounded-lg border bg-card p-4">
      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Lane</dt>
        <dd className="font-mono text-[13px]">{draft.task}</dd>
        <dt className="text-muted-foreground">Branch</dt>
        <dd className="font-mono text-[13px] break-all">{draft.branch}</dd>
        <dt className="text-muted-foreground">Starts from</dt>
        <dd className="font-mono text-[13px]">origin/dev</dd>
      </dl>
      <AgentOption checked={thenAgent} onChange={setThenAgent} />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || Boolean(blocked)} title={blocked || undefined} onClick={make}>
          <PlayIcon data-icon="inline-start" />
          {busy ? "Starting" : thenAgent ? "Make the lane and start my agent" : "Make the lane"}
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link href={`/new?issue=${key}`} />}>
          <SlidersHorizontalIcon data-icon="inline-start" />
          Change settings
        </Button>
      </div>
      {blocked && <p className="text-sm text-muted-foreground">{blocked}</p>}
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <p className="text-sm text-pretty text-muted-foreground">Builds SEMOSS on its own port, which takes a few minutes. The agent opens by itself when it is done.</p>
    </section>
  )
}
