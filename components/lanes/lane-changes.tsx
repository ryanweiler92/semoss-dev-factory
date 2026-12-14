"use client"

// What a lane's own checkouts changed since they left dev: the files per checkout, and a file's diff once it is opened.
import { ChevronRightIcon, RefreshCwIcon } from "lucide-react"
import * as React from "react"

import { useJson } from "@/components/lanes/filters"
import { GlowCard } from "@/components/lanes/motion-primitives"
import { Button } from "@/components/ui/button"
import { LoaderOne } from "@/components/ui/loader"
import { DEV_REF, type DiffLine, type FileChange, type FileDiff, type Lane, type RepoChanges, type RepoInfo, diffLines } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

/** useJson, but the last answer stays up while the next one is read, so Refresh closes nothing and moves nothing. */
function useKept<T>(url: string | null) {
  const { data, error, loading } = useJson<T>(url)
  const [kept, setKept] = React.useState<T | null>(null)
  if (data && data !== kept) setKept(data)
  return { data: error ? null : (data ?? kept), error, loading }
}

export function LaneChanges({ lane }: { lane: Lane }) {
  // counts the clicks on Refresh; it is part of every read's address, so each one is made again
  const [round, setRound] = React.useState(0)
  const repos = lane.repos.filter((repo) => repo.role !== "main")
  return (
    <section aria-label={`Changes of ${lane.task} against ${DEV_REF}`} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <p className="max-w-[72ch] text-sm text-pretty">
          Everything this lane&apos;s checkouts changed since they left <span className="font-mono text-[13px]">{DEV_REF}</span>: commits, edits that are
          not committed yet, and new files that are not added yet. Dev is as this machine last fetched it.
        </p>
        <Button variant="outline" size="sm" onClick={() => setRound((old) => old + 1)}>
          <RefreshCwIcon data-icon="inline-start" />
          Refresh
        </Button>
      </div>
      {repos.map((repo) => (
        <Checkout key={repo.name} task={lane.task} repo={repo} round={round} />
      ))}
      {repos.length === 0 && <p className="text-sm text-muted-foreground">This lane has no checkout of its own, so there is nothing to compare.</p>}
    </section>
  )
}

function Checkout({ task, repo, round }: { task: string; repo: RepoInfo; round: number }) {
  const url = `/api/changes/${task}/${repo.name}`
  const { data, error, loading } = useKept<RepoChanges>(`${url}?round=${round}`)
  const title = React.useId()
  const total = data ? data.files.length + data.more : 0
  return (
    <section aria-labelledby={title} className="flex flex-col gap-2">
      <h2 id={title} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-semibold">
        {repo.name}
        <span className="font-mono text-[13px] font-normal wrap-anywhere text-muted-foreground">
          {repo.branch.startsWith("detached@") ? `at ${repo.branch.slice(9)}` : repo.branch}
        </span>
        {data && total > 0 && (
          <span className="font-normal text-muted-foreground">
            {total} file{total === 1 ? "" : "s"} changed since {data.base}
          </span>
        )}
        {loading && (
          <span role="status" className="inline-flex items-center gap-2 font-normal text-muted-foreground">
            <LoaderOne />
            asking git
          </span>
        )}
      </h2>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          Could not compare this checkout with {DEV_REF}. {error}
        </p>
      ) : !data ? null : total === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing changed here since it left {DEV_REF} at {data.base}.
        </p>
      ) : (
        <>
          <GlowCard variant="lanes">
            <ul className="flex flex-col divide-y">
              {data.files.map((file) => (
                <FileRow key={file.path} url={url} file={file} round={round} />
              ))}
            </ul>
          </GlowCard>
          {data.more > 0 && <p className="text-sm text-muted-foreground">{data.more} more changed files are not listed here. git status in the checkout shows them all.</p>}
        </>
      )}
    </section>
  )
}

function FileRow({ url, file, round }: { url: string; file: FileChange; round: number }) {
  const [open, setOpen] = React.useState(false)
  const { data, error } = useKept<FileDiff>(open ? `${url}?round=${round}&file=${encodeURIComponent(file.path)}` : null)
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((old) => !old)}
        className="flex w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left text-sm transition-colors hover:bg-muted/65 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
      >
        <ChevronRightIcon aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-90")} />
        <span className="min-w-0 flex-1 font-mono text-[13px] wrap-anywhere">{file.path}</span>
        {file.untracked ? (
          <span className="shrink-0 text-xs text-muted-foreground">new, not added yet</span>
        ) : file.added === null ? (
          <span className="shrink-0 text-xs text-muted-foreground">binary</span>
        ) : (
          <span className="shrink-0 font-mono text-[13px] tabular-nums">
            <span className="text-ready">+{file.added}</span> <span className="text-destructive">-{file.deleted}</span>
          </span>
        )}
      </button>
      {open &&
        (error ? (
          <p role="alert" className="border-t px-3.5 py-2.5 text-sm text-destructive">
            Could not read this file&apos;s diff. {error}
          </p>
        ) : data ? (
          <Diff diff={data} label={`Diff of ${file.path}`} />
        ) : (
          <p role="status" className="border-t px-3.5 py-2.5 text-sm text-muted-foreground">
            Asking git...
          </p>
        ))}
    </li>
  )
}

const LINE: Record<DiffLine["kind"], string> = {
  meta: "text-muted-foreground",
  hunk: "bg-muted",
  add: "bg-ready/15",
  del: "bg-destructive/10",
  same: "",
}

function Diff({ diff, label }: { diff: FileDiff; label: string }) {
  const lines = React.useMemo(() => diffLines(diff.text), [diff.text])
  if (!lines.length) return <p className="border-t px-3.5 py-2.5 text-sm text-muted-foreground">This file is now the same as it was in dev.</p>
  return (
    // focusable, so the keyboard can scroll a long diff
    <div role="group" aria-label={label} tabIndex={0} className="max-h-[70vh] overflow-y-auto border-t bg-background py-1.5 font-mono text-xs leading-5 [tab-size:4]">
      {lines.map((line, index) => (
        <div key={index} className={cn("px-3.5 break-words whitespace-pre-wrap", LINE[line.kind])}>
          {line.text || " "}
        </div>
      ))}
      {diff.cut && <p className="px-3.5 pt-1.5 font-sans text-sm text-muted-foreground">This file&apos;s diff goes on, but it is too long to show here.</p>}
    </div>
  )
}
