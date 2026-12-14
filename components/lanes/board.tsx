"use client"

// The home page: every lane as a tile, in three columns by what it needs from you.
import { ExternalLinkIcon, PlusIcon, TicketIcon } from "lucide-react"
import { AnimatePresence, LayoutGroup, motion } from "motion/react"
import Link from "next/link"
import * as React from "react"

import { CopyButton, LaneLine } from "@/components/lanes/bits"
import { LaneControls } from "@/components/lanes/lane-controls"
import { IssueLine, LaneMark, PageHeader, type Tone, VERBS, Warning, laneColumn, laneStatus, markText } from "@/components/lanes/lane-parts"
import { FAST_EASE, GlowCard, StatusBeacon } from "@/components/lanes/motion-primitives"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { HoverEffectGroup, HoverEffectItem } from "@/components/ui/card-hover-effect"
import { DottedGlowBackground } from "@/components/ui/dotted-glow-background"
import type { GlowingVariant } from "@/components/ui/glowing-effect"
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient"
import { MovingBorderContainer } from "@/components/ui/moving-border"
import type { JobSummary, Lane } from "@/lib/lanes/logic"

const COLUMNS = [
  { key: "running", title: "Running", tone: "ready" as const, empty: "No lane is running. Start one from Parked, or make a new one." },
  { key: "parked", title: "Parked", tone: "off" as const, empty: "Stopped lanes wait here with their code and data, holding no port." },
  { key: "attention", title: "Needs a look", tone: "problem" as const, empty: "Nothing is half-made or broken." },
] as const

function glowVariantFor(tone: Tone): GlowingVariant {
  if (tone === "ready") return "ready"
  if (tone === "busy") return "busy"
  if (tone === "problem") return "problem"
  return "lanes"
}

function LaneTile({ lane, index }: { lane: Lane; index: number }) {
  const { tone, word, detail } = laneStatus(lane)
  const busy = lane.job?.status === "running"
  const active = busy || lane.state === "starting"
  const mine = lane.repos.filter((repo) => repo.role === "branch" || repo.role === "attached")
  const client = lane.links[0]

  const content = (
    <div className="flex flex-col">
      {active && <LaneLine busy />}
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex items-start gap-3">
          <LaneMark tone={tone} small>
            {markText(lane)}
          </LaneMark>
          <div className="min-w-0 flex-1">
            <h3 id={`tile-${lane.task}`} className="truncate leading-tight font-semibold">
              <Link href={`/lanes/${lane.task}`} className="underline decoration-transparent transition-colors hover:decoration-foreground">
                {lane.task}
              </Link>
            </h3>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{word}</span>
              {detail && <span>{detail}</span>}
              {lane.repos.some((repo) => repo.role === "branch" || repo.role === "build-copy") && (
                <span>{lane.checkout === "clone" ? "Full clone" : "Worktree"}</span>
              )}
            </p>
          </div>
          {lane.instructions && (
            <CopyButton
              className="-mt-1 -mr-1"
              text={`Work in lane "${lane.task}". First read ${lane.instructions} and follow it.`}
              label="Copy one line that sends an agent to this lane"
            />
          )}
        </div>
        {lane.issue && <IssueLine issue={lane.issue} />}
        {mine.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs">
            {mine.map((repo) => (
              <li key={repo.name} className="flex min-w-0 items-center gap-2">
                <span className="w-16 shrink-0 text-muted-foreground">{repo.name}</span>
                <span className="truncate font-mono">{repo.branch}</span>
                {repo.dirty && <Warning>changed</Warning>}
              </li>
            ))}
          </ul>
        )}
        {busy && lane.job?.lastLine && (
          <p className="truncate rounded bg-muted/70 px-2 py-1 font-mono text-xs text-muted-foreground">{lane.job.lastLine}</p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          {client && (
            <Button
              size="sm"
              variant="outline"
              nativeButton={false}
              render={<a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.label} of ${lane.task}, opens in a new tab`} />}
            >
              {client.label}
              <ExternalLinkIcon data-icon="inline-end" />
            </Button>
          )}
          <LaneControls lane={lane} compact />
        </div>
      </div>
    </div>
  )

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.035, 0.14), ease: FAST_EASE }}
    >
      <HoverEffectItem id={`lane-${lane.task}`} className="rounded-xl p-1" highlightClassName="rounded-2xl bg-muted/70 dark:bg-muted/40">
        {active ? (
          <MovingBorderContainer
            as="article"
            aria-labelledby={`tile-${lane.task}`}
            borderRadius="0.75rem"
            duration={2800}
            containerClassName="w-full"
            borderClassName="size-28 bg-[radial-gradient(var(--busy)_35%,transparent_65%)] opacity-90"
            className="block w-full border border-busy/35 bg-card text-card-foreground"
          >
            {content}
          </MovingBorderContainer>
        ) : (
          <GlowCard as="article" aria-labelledby={`tile-${lane.task}`} variant={glowVariantFor(tone)}>
            {content}
          </GlowCard>
        )}
      </HoverEffectItem>
    </motion.div>
  )
}

/** A command for a lane that is not on disk yet (a create in its first seconds) or never got there. */
function StrayTile({ job, index }: { job: JobSummary; index: number }) {
  const { dismiss } = useLanes()
  const running = job.status === "running"
  const body = (
    <div className="flex flex-col">
      {running && <LaneLine busy />}
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex items-start gap-3">
          <LaneMark tone={running ? "busy" : "problem"} small>
            new
          </LaneMark>
          <div className="min-w-0 flex-1">
            <h3 className="truncate leading-tight font-semibold">
              <Link href={`/lanes/${job.lane}`} className="underline decoration-transparent transition-colors hover:decoration-foreground">
                {job.lane}
              </Link>
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {running ? `${VERBS[job.action] ?? "Working"}...` : job.action === "new" ? "Not created" : "Not fully removed"}
              </span>
            </p>
          </div>
        </div>
        {job.lastLine && <p className="truncate rounded bg-muted/70 px-2 py-1 font-mono text-xs text-muted-foreground">{job.lastLine}</p>}
        {!running && (
          <div className="flex flex-wrap gap-1.5">
            {job.action === "new" && (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/new?retry=${job.lane}`} />}>
                Edit and try again
              </Button>
            )}
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/lanes/${job.lane}`} />}>
              See output
            </Button>
            <Button size="sm" variant="ghost" onClick={() => dismiss(job.id)}>
              Dismiss
            </Button>
          </div>
        )}
      </div>
    </div>
  )

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.035, 0.14), ease: FAST_EASE }}
    >
      <HoverEffectItem id={`stray-${job.id}`} className="rounded-xl p-1" highlightClassName="rounded-2xl bg-muted/70 dark:bg-muted/40">
        {running ? (
          <MovingBorderContainer
            as="article"
            borderRadius="0.75rem"
            duration={2800}
            containerClassName="w-full"
            borderClassName="size-28 bg-[radial-gradient(var(--busy)_35%,transparent_65%)] opacity-90"
            className="block w-full border border-busy/35 bg-card text-card-foreground"
          >
            {body}
          </MovingBorderContainer>
        ) : (
          <GlowCard as="article" variant="problem">
            {body}
          </GlowCard>
        )}
      </HoverEffectItem>
    </motion.div>
  )
}

export function Board() {
  const state = useLaneState()
  const { dismissed } = useLanes()
  const strays = state.strayJobs.filter((job) => !dismissed.includes(job.id))
  const lanesIn = (key: string) => state.lanes.filter((lane) => laneColumn(lane) === key)
  const straysIn = (key: string) => strays.filter((job) => (key === "running" ? job.status === "running" : key === "attention" && job.status !== "running"))
  const running = lanesIn("running").length
  const canCreate = state.toolFound && Boolean(state.setup.runtimeBase)

  return (
    <div className="flex flex-col gap-7">
      <PageHeader
        title="Board"
        actions={
          <>
            <Button variant="outline" nativeButton={false} render={<Link href="/issues" />}>
              <TicketIcon data-icon="inline-start" />
              Work an issue
            </Button>
            {canCreate ? (
              <HoverBorderGradient as={Link} href="/new">
                <PlusIcon className="size-4" />
                New lane
              </HoverBorderGradient>
            ) : (
              <Button disabled nativeButton={false} render={<Link href="/new" aria-disabled />}>
                <PlusIcon data-icon="inline-start" />
                New lane
              </Button>
            )}
          </>
        }
      >
        {state.lanes.length
          ? `${state.lanes.length} lane${state.lanes.length === 1 ? "" : "s"}, ${running} running. Three can run at once; a parked lane keeps everything and holds no port.`
          : "A lane is a second SEMOSS beside your main one: its own code folders on their own branch, its own files and database, its own port. Make one per piece of work, or per agent."}
      </PageHeader>

      <LayoutGroup>
        <div className="grid items-start gap-6 xl:grid-cols-3">
          {COLUMNS.map((column) => {
            const lanes = lanesIn(column.key)
            const jobs = straysIn(column.key)
            const count = lanes.length + jobs.length
            return (
              <section key={column.key} aria-labelledby={`col-${column.key}`} className="flex min-w-0 flex-col gap-2">
                <h2 id={`col-${column.key}`} className="flex items-center gap-2 border-b pb-2.5 text-sm font-semibold">
                  {count > 0 && column.key === "running" && <StatusBeacon tone="ready" />}
                  {count > 0 && column.key === "attention" && <StatusBeacon tone="problem" />}
                  <span>{column.title}</span>
                  <motion.span
                    key={count}
                    initial={{ scale: 0.85, opacity: 0.6 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground tabular-nums"
                  >
                    {count}
                  </motion.span>
                </h2>
                <HoverEffectGroup className="-mx-1 flex flex-col gap-1">
                  <AnimatePresence mode="popLayout" initial={false}>
                    {jobs.map((job, idx) => (
                      <StrayTile key={job.id} job={job} index={idx} />
                    ))}
                    {lanes.map((lane, idx) => (
                      <LaneTile key={lane.task} lane={lane} index={jobs.length + idx} />
                    ))}
                  </AnimatePresence>
                </HoverEffectGroup>
                {count === 0 && (
                  <div className="relative overflow-hidden rounded-xl border border-dashed px-4 py-5 text-sm text-pretty text-muted-foreground">
                    <DottedGlowBackground
                      gap={18}
                      radius={1}
                      color="rgba(120, 120, 130, 0.18)"
                      darkColor="rgba(220, 220, 230, 0.14)"
                      glowColor="rgba(218, 175, 45, 0.45)"
                      opacity={0.35}
                      speedScale={0.5}
                    />
                    <p className="relative z-10">{column.empty}</p>
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </LayoutGroup>
    </div>
  )
}
