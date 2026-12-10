"use client"

// The home page: every lane as a tile, in three columns by what it needs from you.
import { ExternalLinkIcon, PlusIcon, TicketIcon } from "lucide-react"
import Link from "next/link"
import * as React from "react"

import { CopyButton, LaneLine } from "@/components/lanes/bits"
import { Button } from "@/components/ui/button"
import { LaneControls } from "@/components/lanes/lane-controls"
import { IssueLine, LaneMark, PageHeader, VERBS, Warning, laneColumn, laneStatus, markText } from "@/components/lanes/lane-parts"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import type { JobSummary, Lane } from "@/lib/lanes/logic"

const COLUMNS = [
  { key: "running", title: "Running", empty: "No lane is running. Start one from Parked, or make a new one." },
  { key: "parked", title: "Parked", empty: "Stopped lanes wait here with their code and data, holding no port." },
  { key: "attention", title: "Needs a look", empty: "Nothing is half-made or broken." },
] as const

function LaneTile({ lane }: { lane: Lane }) {
  const { tone, word, detail } = laneStatus(lane)
  const busy = lane.job?.status === "running"
  const mine = lane.repos.filter((repo) => repo.role === "branch" || repo.role === "attached")
  const client = lane.links[0]
  return (
    <article aria-labelledby={`tile-${lane.task}`} className="overflow-hidden rounded-lg border bg-card text-card-foreground">
      {(busy || lane.state === "starting") && <LaneLine busy />}
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex items-start gap-3">
          <LaneMark tone={tone} small>
            {markText(lane)}
          </LaneMark>
          <div className="min-w-0 flex-1">
            <h3 id={`tile-${lane.task}`} className="truncate leading-tight font-semibold">
              <Link href={`/lanes/${lane.task}`} className="underline decoration-transparent hover:decoration-foreground">
                {lane.task}
              </Link>
            </h3>
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{word}</span>
              {detail && <span>{detail}</span>}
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
        {busy && lane.job?.lastLine && <p className="truncate font-mono text-xs text-muted-foreground">{lane.job.lastLine}</p>}
        <div className="flex flex-wrap items-center gap-1.5">
          {client && (
            <Button size="sm" variant="outline" nativeButton={false} render={<a href={client.url} target="_blank" rel="noreferrer" aria-label={`${client.label} of ${lane.task}, opens in a new tab`} />}>
              {client.label}
              <ExternalLinkIcon data-icon="inline-end" />
            </Button>
          )}
          <LaneControls lane={lane} compact />
        </div>
      </div>
    </article>
  )
}

/** A command for a lane that is not on disk yet (a create in its first seconds) or never got there. */
function StrayTile({ job }: { job: JobSummary }) {
  const { dismiss } = useLanes()
  const running = job.status === "running"
  return (
    <article className="overflow-hidden rounded-lg border bg-card text-card-foreground">
      {running && <LaneLine busy />}
      <div className="flex flex-col gap-3 p-3.5">
        <div className="flex items-start gap-3">
          <LaneMark tone={running ? "busy" : "problem"} small>
            new
          </LaneMark>
          <div className="min-w-0 flex-1">
            <h3 className="truncate leading-tight font-semibold">
              <Link href={`/lanes/${job.lane}`} className="underline decoration-transparent hover:decoration-foreground">
                {job.lane}
              </Link>
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{running ? `${VERBS[job.action] ?? "Working"}...` : job.action === "new" ? "Not created" : "Not fully removed"}</span>
            </p>
          </div>
        </div>
        {job.lastLine && <p className="truncate font-mono text-xs text-muted-foreground">{job.lastLine}</p>}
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
    </article>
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
            <Button disabled={!canCreate} nativeButton={false} render={<Link href="/new" aria-disabled={!canCreate} />}>
              <PlusIcon data-icon="inline-start" />
              New lane
            </Button>
          </>
        }
      >
        {state.lanes.length
          ? `${state.lanes.length} lane${state.lanes.length === 1 ? "" : "s"}, ${running} running. Three can run at once; a parked lane keeps everything and holds no port.`
          : "A lane is a second SEMOSS beside your main one: its own code folders on their own branch, its own files and database, its own port. Make one per piece of work, or per agent."}
      </PageHeader>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        {COLUMNS.map((column) => {
          const lanes = lanesIn(column.key)
          const jobs = straysIn(column.key)
          const count = lanes.length + jobs.length
          return (
            <section key={column.key} aria-labelledby={`col-${column.key}`} className="flex min-w-0 flex-col gap-3">
              <h2 id={`col-${column.key}`} className="flex items-baseline gap-2 border-b pb-2 text-sm font-semibold">
                {column.title}
                <span className="font-mono text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
              </h2>
              {jobs.map((job) => (
                <StrayTile key={job.id} job={job} />
              ))}
              {lanes.map((lane) => (
                <LaneTile key={lane.task} lane={lane} />
              ))}
              {count === 0 && <p className="rounded-lg border border-dashed px-3.5 py-4 text-sm text-pretty text-muted-foreground">{column.empty}</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
