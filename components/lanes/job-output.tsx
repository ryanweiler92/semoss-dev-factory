"use client"

import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import * as React from "react"

import { ago, secondsBetween, timer, took, useNow } from "@/components/lanes/bits"
import { Button } from "@/components/ui/button"
import type { JobSummary } from "@/lib/lanes/logic"

const KEEP_LINES = 3000
// colour codes a tool may print anyway; built from the character code so the pattern holds no control character
const ANSI = new RegExp(String.fromCharCode(27) + "\\[[0-9;?]*[A-Za-z]", "g")

/** One command: how it went, and its output on demand. Render it with `key={job.id}`. */
export function JobPanel({ job, children }: { job: JobSummary; children?: React.ReactNode }) {
  const now = useNow()
  // a command that is running or went wrong shows its output straight away
  const [open, setOpen] = React.useState(job.status !== "done")
  const running = job.status === "running"
  const seconds = secondsBetween(job.startedAt, running ? now : Date.parse(job.endedAt ?? job.startedAt))
  const ended = ago(job.endedAt, now)
  const when = ended && ` ${ended}` // empty for the moment before the clock starts

  return (
    <div className="flex flex-col gap-3 p-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex min-w-0 items-start gap-2 text-sm">
          {running ? (
            <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-busy" />
          ) : job.status === "done" ? (
            <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ready" />
          ) : (
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          )}
          <span className="min-w-0 text-pretty">
            <span className="font-medium">{job.title}</span>
            {running && (
              <>
                {" · "}
                <span className="font-mono text-[13px] tabular-nums">{timer(seconds)}</span>
              </>
            )}
            {job.status === "done" && ` finished${when}. It took ${took(seconds)}.`}
            {job.status === "failed" && ` failed${when}${job.exitCode === null ? "" : ` (exit code ${job.exitCode})`}.`}
            {job.status === "interrupted" && ` was cut off${when}, before it finished: this Mac restarted or the command was stopped. Run it again.`}
          </span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {children}
          <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide output" : "Show output"}
          </Button>
        </div>
      </div>
      {!open && running && job.lastLine && <p className="truncate font-mono text-xs text-muted-foreground">{job.lastLine}</p>}
      {open && <JobLog job={job} />}
    </div>
  )
}

function JobLog({ job }: { job: JobSummary }) {
  // null until the first read has come back
  const [text, setText] = React.useState<string | null>(null)
  const [unreadable, setUnreadable] = React.useState(false)
  const box = React.useRef<HTMLPreElement>(null)
  const atBottom = React.useRef(true)

  React.useEffect(() => {
    let stopped = false
    let next = 0
    let again: ReturnType<typeof setTimeout> | undefined
    async function read() {
      try {
        const response = await fetch(`/api/jobs/${job.id}?from=${next}`, { cache: "no-store" })
        if (!response.ok) throw new Error(String(response.status))
        const part = (await response.json()) as { job: JobSummary; text: string; next: number }
        if (stopped) return
        next = part.next
        setUnreadable(false)
        const clean = part.text.replace(ANSI, "").replace(/\r/g, "")
        setText((old) => {
          const all = (old ?? "") + clean
          const lines = all.split("\n")
          return lines.length > KEEP_LINES ? lines.slice(-KEEP_LINES).join("\n") : all
        })
        // every second while it runs; once it is over, straight on until the rest has been handed over
        if (part.job.status === "running") again = setTimeout(read, 1000)
        else if (part.text) again = setTimeout(read, 0)
      } catch {
        if (stopped) return
        setUnreadable(true)
        again = setTimeout(read, 3000)
      }
    }
    read()
    return () => {
      stopped = true
      clearTimeout(again)
    }
  }, [job.id])

  // follow new output, unless the reader has scrolled up to look at something
  React.useLayoutEffect(() => {
    if (box.current && atBottom.current) box.current.scrollTop = box.current.scrollHeight
  }, [text])

  return (
    <div className="flex flex-col gap-1.5">
      <pre
        ref={box}
        role="group"
        tabIndex={0}
        aria-label={`Output of ${job.title}`}
        onScroll={(event) => {
          const el = event.currentTarget
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        className="max-h-72 overflow-auto rounded-2xl bg-muted px-3 py-2.5 font-mono text-xs leading-5 break-words whitespace-pre-wrap"
      >
        {text || (
          <span className="text-foreground/70">
            {text === null ? "Reading the output…" : job.status === "running" ? "Waiting for the first line of output…" : "This command printed nothing."}
          </span>
        )}
      </pre>
      {unreadable && (
        <p role="status" className="text-sm">
          Cannot read the output right now. Trying again every few seconds.
        </p>
      )}
    </div>
  )
}
