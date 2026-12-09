"use client"

import {
  EllipsisIcon,
  ExternalLinkIcon,
  HammerIcon,
  PlayIcon,
  PlusIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  ScrollTextIcon,
  SquareIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react"
import * as React from "react"

import { Command, CopyButton, LaneLine, ago, sendCommand, useNow } from "@/components/lanes/bits"
import { JobPanel } from "@/components/lanes/job-output"
import { LaneLogs } from "@/components/lanes/lane-logs"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { type JobSummary, type Lane, MAIN_PORT, type RepoInfo, slotPorts } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

const VERBS: Record<string, string> = {
  new: "Creating",
  up: "Starting",
  down: "Stopping",
  reload: "Reloading",
  "reload-full": "Rebuilding",
  "reset-data": "Resetting its data",
  rm: "Removing",
}

type Tone = "ready" | "busy" | "problem" | "idle" | "outline"
const TONES: Record<Tone, string> = {
  ready: "bg-ready text-ready-foreground",
  busy: "bg-busy text-busy-foreground",
  problem: "bg-destructive text-destructive-foreground",
  idle: "bg-muted",
  outline: "border border-foreground/45",
}

/** What a lane is doing, in a colour and in words. A running command wins over the server's state. */
export function laneStatus(lane: Lane): { tone: Tone; word: string; detail: string } {
  if (lane.job?.status === "running") return { tone: "busy", word: `${VERBS[lane.job.action] ?? "Working"}…`, detail: "" }
  switch (lane.state) {
    case "ready":
      return { tone: "ready", word: "Ready", detail: lane.slot ? `on port ${slotPorts(lane.slot).http}` : "" }
    case "starting":
      return { tone: "busy", word: "Starting…", detail: "its server is up but does not answer yet" }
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

/** The block that leads a lane: its port, in the colour of its state. */
function LaneMark({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span aria-hidden className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl font-mono text-[13px] font-semibold tabular-nums", TONES[tone])}>
      {children}
    </span>
  )
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-busy" />
      {children}
    </span>
  )
}

function RepoRow({ repo }: { repo: RepoInfo }) {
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

export function LaneCard({ lane, cli, onChanged }: { lane: Lane; cli: string; onChanged: () => void }) {
  const now = useNow()
  const titleId = React.useId()
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [asking, setAsking] = React.useState<"rm" | "reset-data" | null>(null)
  const [force, setForce] = React.useState(false)
  const [logsOpen, setLogsOpen] = React.useState(false)

  const { tone, word, detail } = laneStatus(lane)
  const full = lane.mode === "full"
  // a lane with a server of its own, which is where logs come from
  const hasServer = full && lane.state !== "unfinished"
  const busy = lane.job?.status === "running"
  const locked = busy || sending
  const canStart = lane.state === "stopped" || lane.state === "unknown"
  const canStop = lane.state === "ready" || lane.state === "starting" || lane.state === "unknown"
  const made = ago(lane.createdAt, now)
  // semoss-env refuses to remove these unless it is told to throw the changes away
  const dirty = lane.repos.filter((repo) => repo.dirty && (repo.role === "branch" || repo.role === "build-copy"))
  const branches = [...new Set(lane.repos.filter((repo) => repo.role === "branch").map((repo) => repo.branch))]
  const ownDb = full && !lane.dbShared && lane.db !== ""

  function ask(what: "rm" | "reset-data") {
    setForce(false)
    setAsking(what)
  }
  async function run(action: string, extra: Record<string, unknown> = {}) {
    setAsking(null)
    setSending(true)
    setError(await sendCommand({ action, task: lane.task, ...extra }))
    setSending(false)
    onChanged()
  }

  return (
    <article id={`lane-${lane.task}`} aria-labelledby={titleId} className="scroll-mt-6 rounded-3xl border bg-card text-card-foreground">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <LaneMark tone={tone}>
            {lane.state === "unfinished" && !busy ? <TriangleAlertIcon className="size-5" /> : !full ? "UI" : lane.slot ? slotPorts(lane.slot).http : <PlusIcon className="size-5" />}
          </LaneMark>
          <div className="min-w-0">
            <h3 id={titleId} className="truncate text-base font-semibold">
              {lane.task}
            </h3>
            <p className="text-sm text-pretty text-muted-foreground">
              <span className="font-medium text-foreground">{word}</span>
              {detail && ` · ${detail}`}
              {made && !detail && !busy && ` · made ${made}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!full || lane.state === "unfinished" ? (
            <Button variant={full ? "destructive" : "outline"} disabled={locked} onClick={() => ask("rm")}>
              <Trash2Icon data-icon="inline-start" />
              Remove…
            </Button>
          ) : (
            <>
              {canStart && (
                <Button disabled={locked} title="Start this lane with its last build" onClick={() => run("up")}>
                  <PlayIcon data-icon="inline-start" />
                  Start
                </Button>
              )}
              <Button
                variant={canStart ? "outline" : "default"}
                disabled={locked}
                title={canStart ? "Build your code changes into this lane, then start it" : "Build your code changes into this lane and restart it"}
                onClick={() => run("reload")}
              >
                <RefreshCwIcon data-icon="inline-start" />
                Reload
              </Button>
              {canStop && (
                <Button variant="outline" disabled={locked} title="Stop this lane's server. Its code, files and database stay" onClick={() => run("down")}>
                  <SquareIcon data-icon="inline-start" />
                  Stop
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger disabled={locked} render={<Button variant="outline" size="icon" aria-label={`More actions for ${lane.task}`} />}>
                  <EllipsisIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => run("reload-full")}>
                      <HammerIcon />
                      Rebuild in full
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => ask("reset-data")}>
                      <RotateCcwIcon />
                      Reset data…
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuItem onClick={() => ask("rm")}>
                      <Trash2Icon className="text-destructive" />
                      Remove lane…
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
        </div>
      </header>

      {error && (
        <p role="alert" className="px-4 pb-4 text-sm text-destructive sm:px-5">
          {error}
        </p>
      )}

      <LaneLine busy={busy || lane.state === "starting"} />

      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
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
                {!lane.redis && <span>no Redis</span>}
                {lane.scheduler && <Warning>runs scheduled jobs</Warning>}
              </dd>
            </>
          )}
        </dl>

        {(lane.servesMainWeb || !full) && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-pretty">
              {full
                ? "This lane has its own SemossWeb folder, but no build of it yet, so its pages show the main server's UI. To see your UI changes, run the lane's dev server in a terminal:"
                : "To see this lane's UI, run its dev server in a terminal:"}
            </p>
            <Command text={`${cli} ui ${lane.task} --package collaboration`} />
          </div>
        )}

        {(lane.links.length > 0 || lane.instructions || hasServer) && (
          <div className="flex flex-wrap items-center gap-2">
            {lane.links.map((link) => (
              <Button
                key={link.label}
                variant="outline"
                nativeButton={false}
                render={<a href={link.url} target="_blank" rel="noreferrer" aria-label={`${link.label} of ${lane.task}, opens in a new tab`} />}
              >
                {link.label}
                <ExternalLinkIcon data-icon="inline-end" />
              </Button>
            ))}
            {lane.instructions && (
              <CopyButton
                // the same words work typed by hand; the file says the rest and this page keeps it current
                text={`Work in lane "${lane.task}". First read ${lane.instructions} and follow it.`}
                label="Copy one line to paste to another agent. It sends the agent to this lane's instruction file, which this page keeps up to date"
              >
                Copy agent instructions
              </CopyButton>
            )}
            {hasServer && (
              <Button variant="outline" aria-expanded={logsOpen} onClick={() => setLogsOpen(!logsOpen)}>
                <ScrollTextIcon data-icon="inline-start" />
                {logsOpen ? "Hide logs" : "Show logs"}
              </Button>
            )}
          </div>
        )}

        {hasServer && logsOpen && <LaneLogs lane={lane} />}
      </div>

      {lane.job && (
        <>
          <LaneLine />
          <JobPanel key={lane.job.id} job={lane.job} />
        </>
      )}

      <AlertDialog open={asking === "rm"} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove the lane {lane.task}?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone. The main server and its checkouts are not touched.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
            {full && <li>Its server is stopped.</li>}
            <li>
              Its folder is deleted, with the lane&apos;s code folders in it: <span className="font-mono text-[13px] wrap-anywhere">{lane.dir}</span>
            </li>
            {ownDb && (
              <li>
                Its database <span className="font-mono text-[13px] wrap-anywhere">{lane.db}</span> is deleted.
              </li>
            )}
            {branches.map((branch) => (
              <li key={branch}>
                The branch <span className="font-mono text-[13px] wrap-anywhere">{branch}</span> is deleted too, unless it holds work that is not merged yet. Then it stays.
              </li>
            ))}
          </ul>
          {dirty.length > 0 && (
            <label className="flex items-start gap-3 rounded-2xl border border-destructive/50 p-3 text-sm leading-relaxed">
              <Checkbox className="mt-0.5" checked={force} onCheckedChange={setForce} />
              <span>
                <span className="font-medium text-destructive">{dirty.map((repo) => repo.name).join(" and ")} {dirty.length > 1 ? "have" : "has"} changes in this lane that are not committed.</span>{" "}
                Delete those changes with the lane.
              </span>
            </label>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the lane</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={dirty.length > 0 && !force} onClick={() => run("rm", { force: dirty.length > 0 && force })}>
              Remove lane
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={asking === "reset-data"} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset the data of {lane.task}?</AlertDialogTitle>
            <AlertDialogDescription>
              The lane is stopped, then its files{ownDb && " and its database"} are replaced with a fresh copy of the main server&apos;s. Everything made inside
              this lane&apos;s SEMOSS since then is lost: projects, chats, settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="text-sm leading-relaxed text-pretty">
            Your code and branches are not touched. The lane stays stopped until you start it again.
            {lane.dbShared && " Its database is the main server's own, and that is left as it is."}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the data</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => run("reset-data")}>
              Reset data
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  )
}

/** A command for a lane that is not on disk: a create still in its first seconds, or one that failed before the lane existed. */
export function StrayJobCard({ job, onRetry, onDismiss }: { job: JobSummary; onRetry: () => void; onDismiss: () => void }) {
  const running = job.status === "running"
  const creating = job.action === "new"
  return (
    <article className="rounded-3xl border bg-card text-card-foreground">
      <header className="flex items-center gap-3 p-4 sm:p-5">
        <LaneMark tone={running ? "busy" : "problem"}>
          {!running ? <TriangleAlertIcon className="size-5" /> : creating ? <PlusIcon className="size-5" /> : <Trash2Icon className="size-5" />}
        </LaneMark>
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">{job.lane}</h3>
          <p className="text-sm text-pretty text-muted-foreground">
            <span className="font-medium text-foreground">{running ? `${VERBS[job.action] ?? "Working"}…` : creating ? "Not created" : "Not fully removed"}</span>
            {!running && (creating ? " · the command stopped before the lane existed" : " · the command stopped part-way")}
          </p>
        </div>
      </header>
      <LaneLine busy={running} />
      <JobPanel key={job.id} job={job}>
        {!running && creating && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Edit and try again
          </Button>
        )}
        {!running && (
          <Button variant="ghost" size="sm" onClick={onDismiss}>
            Dismiss
          </Button>
        )}
      </JobPanel>
    </article>
  )
}
