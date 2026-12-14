"use client"

// One panel for an issue: make its lane and start the agent in one click, or, once the lane exists, start or reopen the agent.
import { Loader2Icon, PlayIcon, SlidersHorizontalIcon } from "lucide-react"
import Link from "next/link"
import * as React from "react"

import { AgentOption, queueAgent } from "@/components/lanes/auto-start"
import { LaneLine, sendCommand } from "@/components/lanes/bits"
import { CheckoutChoice, preferredCheckout } from "@/components/lanes/checkout-choice"
import { SchedulerChoice, laneStatus } from "@/components/lanes/lane-parts"
import { StartAgent } from "@/components/lanes/launch"
import { GlowCard } from "@/components/lanes/motion-primitives"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient"
import { MovingBorderContainer } from "@/components/ui/moving-border"
import { type Issue, issueDraft, issuePrompt, taskError } from "@/lib/lanes/logic"

export function WorkOnIssue({ issue }: { issue: Issue }) {
  const state = useLaneState()
  const { refresh } = useLanes()
  const [checkout, setCheckout] = React.useState(() => preferredCheckout(state.checkoutFlag))
  const [thenAgent, setThenAgent] = React.useState(true)
  const [noScheduler, setNoScheduler] = React.useState(false)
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
      checkout,
      repos: [issue.repo],
      branch: state.branchFlag ? draft.branch : "",
      from: "origin/dev",
      fetch: true,
      noScheduler,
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
    const inner = (
      <div className="flex flex-col gap-3 p-4">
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
      </div>
    )
    return building ? (
      <MovingBorderContainer
        as="section"
        aria-label="Work on this issue"
        borderRadius="0.75rem"
        duration={2800}
        containerClassName="w-full"
        borderClassName="size-28 bg-[radial-gradient(var(--busy)_35%,transparent_65%)] opacity-90"
        className="block w-full border border-busy/35 bg-card"
      >
        {inner}
      </MovingBorderContainer>
    ) : (
      <GlowCard as="section" aria-label="Work on this issue" variant={status.tone === "ready" ? "ready" : "lanes"}>
        {inner}
      </GlowCard>
    )
  }

  return (
    <GlowCard as="section" aria-label="Work on this issue" variant="lanes">
      <div className="flex flex-col gap-3 p-4">
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Lane</dt>
          <dd className="font-mono text-[13px]">{draft.task}</dd>
          <dt className="text-muted-foreground">Branch</dt>
          <dd className="font-mono text-[13px] break-all">{draft.branch}</dd>
          <dt className="text-muted-foreground">Starts from</dt>
          <dd className="font-mono text-[13px]">origin/dev</dd>
        </dl>
        <CheckoutChoice value={checkout} onChange={setCheckout} />
        {state.syncConfigFlag && <SchedulerChoice checked={noScheduler} onChange={setNoScheduler} />}
        <AgentOption checked={thenAgent} onChange={setThenAgent} />
        <div className="flex flex-wrap items-center gap-2">
          <HoverBorderGradient type="button" disabled={busy || Boolean(blocked)} title={blocked || undefined} onClick={make}>
            {busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <PlayIcon aria-hidden />}
            {busy ? "Starting" : thenAgent ? "Make the lane and start my agent" : "Make the lane"}
          </HoverBorderGradient>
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
      </div>
    </GlowCard>
  )
}
