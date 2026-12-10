"use client"

// Start, reload, stop and the rest for one lane, with the two questions asked before a removal or a reset.
import { EllipsisIcon, HammerIcon, PlayIcon, RefreshCwIcon, RotateCcwIcon, SquareIcon, Trash2Icon } from "lucide-react"
import * as React from "react"

import { sendCommand } from "@/components/lanes/bits"
import { useLanes } from "@/components/lanes/provider"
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
import type { Lane } from "@/lib/lanes/logic"

export function LaneControls({ lane, compact }: { lane: Lane; compact?: boolean }) {
  const { refresh } = useLanes()
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [asking, setAsking] = React.useState<"rm" | "reset-data" | null>(null)
  const [force, setForce] = React.useState(false)

  const full = lane.mode === "full"
  const busy = lane.job?.status === "running"
  const locked = busy || sending
  const canStart = lane.state === "stopped" || lane.state === "unknown"
  const canStop = lane.state === "ready" || lane.state === "starting" || lane.state === "unknown"
  // semoss-env refuses to remove these unless it is told to throw the changes away
  const dirty = lane.repos.filter((repo) => repo.dirty && (repo.role === "branch" || repo.role === "build-copy"))
  const branches = [...new Set(lane.repos.filter((repo) => repo.role === "branch").map((repo) => repo.branch))]
  const ownDb = full && !lane.dbShared && lane.db !== ""
  const size = compact ? "sm" : "default"

  function ask(what: "rm" | "reset-data") {
    setForce(false)
    setAsking(what)
  }
  async function run(action: string, extra: Record<string, unknown> = {}) {
    setAsking(null)
    setSending(true)
    setError(await sendCommand({ action, task: lane.task, ...extra }))
    setSending(false)
    refresh()
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {!full || lane.state === "unfinished" ? (
          <Button size={size} variant={full ? "destructive" : "outline"} disabled={locked} onClick={() => ask("rm")}>
            <Trash2Icon data-icon="inline-start" />
            Remove...
          </Button>
        ) : (
          <>
            {canStart && (
              <Button size={size} disabled={locked} title="Start this lane with its last build" onClick={() => run("up")}>
                <PlayIcon data-icon="inline-start" />
                Start
              </Button>
            )}
            <Button
              size={size}
              variant={canStart ? "outline" : "default"}
              disabled={locked}
              title={canStart ? "Build your code changes into this lane, then start it" : "Build your code changes into this lane and restart it"}
              onClick={() => run("reload")}
            >
              <RefreshCwIcon data-icon="inline-start" />
              Reload
            </Button>
            {canStop && (
              <Button size={size} variant="outline" disabled={locked} title="Stop this lane's server. Its code, files and database stay" onClick={() => run("down")}>
                <SquareIcon data-icon="inline-start" />
                Stop
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger disabled={locked} render={<Button variant="outline" size={compact ? "icon-sm" : "icon"} aria-label={`More actions for ${lane.task}`} />}>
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
                    Reset data...
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem onClick={() => ask("rm")}>
                    <Trash2Icon className="text-destructive" />
                    Remove lane...
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {error}
        </p>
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
            <label className="flex items-start gap-3 rounded-lg border border-destructive/50 p-3 text-sm leading-relaxed">
              <Checkbox className="mt-0.5" checked={force} onCheckedChange={setForce} />
              <span>
                <span className="font-medium text-destructive">
                  {dirty.map((repo) => repo.name).join(" and ")} {dirty.length > 1 ? "have" : "has"} changes in this lane that are not committed.
                </span>{" "}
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
    </>
  )
}
