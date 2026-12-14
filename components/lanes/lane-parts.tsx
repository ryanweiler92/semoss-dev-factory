"use client"

// What a lane is doing, and the small pieces every view of a lane uses.
import { ExternalLinkIcon } from "lucide-react"
import { motion } from "motion/react"
import * as React from "react"

import { CopyButton } from "@/components/lanes/bits"
import { StatusBeacon } from "@/components/lanes/motion-primitives"
import { Checkbox } from "@/components/ui/checkbox"
import { type IssueLink, type Lane, MAIN_PORT, type RepoInfo, issueName, linkUrl, slotPorts } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

export const VERBS: Record<string, string> = {
  new: "Creating",
  up: "Starting",
  down: "Stopping",
  reload: "Reloading",
  "reload-full": "Rebuilding",
  "ui-build": "Building its UI",
  "sync-config": "Syncing config",
  "reset-data": "Resetting its data",
  rm: "Removing",
}

export type Tone = "ready" | "busy" | "problem" | "idle" | "outline"
const TONES: Record<Tone, string> = {
  ready: "bg-ready text-ready-foreground shadow-xs",
  busy: "bg-busy text-busy-foreground shadow-xs",
  problem: "bg-destructive text-destructive-foreground shadow-xs",
  idle: "bg-muted text-foreground",
  outline: "border border-foreground/45",
}

/** What a lane is doing, in a colour and in words. A running command wins over the server's state. */
export function laneStatus(lane: Lane): { tone: Tone; word: string; detail: string } {
  if (lane.job?.status === "running") return { tone: "busy", word: `${VERBS[lane.job.action] ?? "Working"}...`, detail: "" }
  switch (lane.state) {
    case "ready":
      return { tone: "ready", word: "Ready", detail: lane.slot ? `on port ${slotPorts(lane.slot).http}` : "" }
    case "starting":
      return { tone: "busy", word: "Starting...", detail: "its server is up but does not answer yet" }
    case "stopped":
      return { tone: "idle", word: "Stopped", detail: "" }
    case "unfinished":
      return { tone: "problem", word: "Not finished", detail: "creating it stopped part-way. Remove it, then create it again" }
    case "unknown":
      return { tone: "idle", word: "Unknown", detail: "this page cannot see which servers are running" }
    case "ui-only":
      return { tone: "outline", word: "UI only", detail: `it uses the main server on port ${MAIN_PORT}` }
  }
}

/** Which board column a lane belongs in. */
export function laneColumn(lane: Lane): "running" | "parked" | "attention" {
  const job = lane.job
  if (job?.status === "running" || lane.state === "ready" || lane.state === "starting") return "running"
  if (lane.state === "unfinished" || lane.state === "unknown") return "attention"
  // a command that went wrong in the last day still needs a look
  if (job && job.status !== "done" && Date.now() - Date.parse(job.endedAt ?? job.startedAt) < 24 * 3600_000) return "attention"
  return "parked"
}

/** The block that leads a lane: its port, in the colour of its state. */
export function LaneMark({ tone, small, children }: { tone: Tone; small?: boolean; children: React.ReactNode }) {
  return (
    <motion.span
      aria-hidden
      layout
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-md font-mono font-semibold tabular-nums transition-colors duration-200",
        small ? "h-7 min-w-12 px-1.5 text-xs" : "h-10 min-w-16 px-2 text-sm",
        TONES[tone]
      )}
    >
      {children}
    </motion.span>
  )
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-busy/40 bg-busy/10 px-2 py-0.5 text-[11px] font-medium">
      <StatusBeacon tone="busy" className="size-2" />
      {children}
    </span>
  )
}

export function SchedulerChoice({ checked, onChange }: { checked: boolean; onChange: (off: boolean) => void }) {
  return (
    <label className="flex basis-full cursor-pointer items-start gap-3 text-sm">
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={onChange} />
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">Disable scheduled jobs in this lane</span>
        <span className="text-pretty text-muted-foreground">
          {checked
            ? "Teamwork routines and other scheduled jobs will stay off in this lane."
            : "Scheduling follows main. The job queue starts empty by default. Copying jobs can send emails or call external services twice."}
        </span>
      </span>
    </label>
  )
}

/** What the lane mark says: its port, UI, or a sign. */
export function markText(lane: Lane): React.ReactNode {
  if (lane.mode !== "full") return "UI"
  return lane.slot ? slotPorts(lane.slot).http : "new"
}

export function RepoRow({ repo }: { repo: RepoInfo }) {
  const commit = repo.branch.startsWith("detached@") ? repo.branch.slice(9) : ""
  return (
    <>
      <dt className="text-muted-foreground">{repo.name}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        {repo.branch === "missing" ? (
          <Warning>its folder is missing</Warning>
        ) : repo.role === "main" ? (
          <span>the main server&apos;s build, not a copy</span>
        ) : repo.role === "build-copy" ? (
          <span>
            build-only copy{commit && " at "}
            {commit && <span className="font-mono text-[13px]">{commit}</span>}
          </span>
        ) : (
          <span className="font-mono text-[13px] wrap-anywhere">{repo.branch}</span>
        )}
        {repo.role === "attached" && <span>a folder this lane was pointed at</span>}
        {repo.dirty && <Warning>uncommitted changes</Warning>}
        {(repo.role === "branch" || repo.role === "attached") && (
          <CopyButton className="-my-1" text={repo.path} label={`Copy the path of this lane's ${repo.name} folder`} />
        )}
      </dd>
    </>
  )
}

export function IssueLine({ issue, className }: { issue: IssueLink; className?: string }) {
  return (
    <a
      href={linkUrl(issue)}
      target="_blank"
      rel="noreferrer"
      title={`${issueName(issue)}: ${issue.title}`}
      className={cn("group/issue inline-flex min-w-0 items-baseline gap-2 text-sm", className)}
    >
      <span className="shrink-0 font-mono text-[13px] text-muted-foreground">
        {issue.pr ? "PR " : ""}#{issue.number}
      </span>
      <span className="truncate underline decoration-foreground/25 transition-colors group-hover/issue:decoration-foreground">{issue.title || issueName(issue)}</span>
      <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 self-center text-muted-foreground transition-transform duration-150 group-hover/issue:translate-x-0.5 group-hover/issue:-translate-y-0.5 group-hover/issue:text-foreground" />
    </a>
  )
}

/** A page's title row: what it is, and its main actions on the right. */
export function PageHeader({ title, children, actions }: { title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-2xl leading-tight font-bold tracking-tight">{title}</h1>
        {children && <div className="max-w-[70ch] text-sm text-pretty text-muted-foreground">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
