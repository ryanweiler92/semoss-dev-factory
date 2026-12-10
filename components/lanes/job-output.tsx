"use client"

import { ChevronDownIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import * as React from "react"

import { ago, secondsBetween, timer, took, useNow } from "@/components/lanes/bits"
import { ExpandCollapse, StatusBeacon } from "@/components/lanes/motion-primitives"
import { Button } from "@/components/ui/button"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import type { JobSummary } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

const KEEP_LINES = 3000
// colour codes a tool may print anyway; built from the character code so the pattern holds no control character
const ANSI = new RegExp(String.fromCharCode(27) + "\\[[0-9;?]*[A-Za-z]", "g")

/** Text that arrives piece by piece (a command's output, a log), kept to its last lines. `box` and `onScroll` go on its <LogBox>. */
export function useLogText() {
  // null until the first piece has come
  const [text, setText] = React.useState<string | null>(null)
  const box = React.useRef<HTMLPreElement>(null)
  const atEnd = React.useRef(true)

  const add = React.useCallback((more: string) => {
    // a carriage return redraws the current line (git progress), so only its last version is kept
    const clean = more.replace(ANSI, "").replace(/\r\n/g, "\n")
    setText((old) => {
      if (old !== null && !clean) return old
      const joined = (old ?? "") + clean
      const cut = joined.lastIndexOf("\n") + 1
      const tail = joined.slice(cut)
      const redrawn = tail.split("\r").filter(Boolean).pop() ?? ""
      const all = joined.slice(0, cut) + redrawn + (tail.endsWith("\r") ? "\r" : "")
      const lines = all.split("\n")
      // someone who has scrolled up to read keeps their place: far fewer lines are dropped above them
      const keep = atEnd.current ? KEEP_LINES : KEEP_LINES * 5
      return lines.length > keep ? lines.slice(-keep).join("\n") : all
    })
  }, [])

  // follow new text, unless the reader has scrolled up to look at something
  React.useLayoutEffect(() => {
    if (box.current && atEnd.current) box.current.scrollTop = box.current.scrollHeight
  }, [text])

  const onScroll = React.useCallback((event: React.UIEvent<HTMLPreElement>) => {
    const el = event.currentTarget
    atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
  }, [])

  return { text, add, box, onScroll }
}

/** The box a command's output or a log is read in; `ref`, `onScroll` and `text` come from useLogText. Its children stand in while there is no text. */
export function LogBox({
  ref,
  onScroll,
  text,
  label,
  className,
  children,
}: Pick<React.ComponentProps<"pre">, "ref" | "onScroll" | "className" | "children"> & { text: string | null; label: string }) {
  return (
    <pre
      ref={ref}
      role="group"
      tabIndex={0}
      aria-label={label}
      onScroll={onScroll}
      className={cn("overflow-auto rounded-md bg-muted px-3 py-2.5 font-mono text-xs leading-5 break-words whitespace-pre-wrap", className)}
    >
      {text || <span className="text-foreground/70">{children}</span>}
    </pre>
  )
}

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
            <StatusBeacon tone="busy" className="mt-1.5" />
          ) : job.status === "done" ? (
            <CircleCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ready" />
          ) : (
            <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          )}
          <span className="min-w-0 text-pretty">
            <span className="font-medium">{job.title}</span>
            {running && (
              <>
                {" "}
                <span className="ml-1 font-mono text-[13px] text-muted-foreground tabular-nums">{timer(seconds)}</span>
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
            <ChevronDownIcon data-icon="inline-end" className={cn("transition-transform duration-150", open && "rotate-180")} />
          </Button>
        </div>
      </div>
      {!open && running && job.lastLine && <p className="truncate font-mono text-xs text-muted-foreground">{job.lastLine}</p>}
      <ExpandCollapse open={open}>
        <JobLog job={job} />
      </ExpandCollapse>
    </div>
  )
}

function JobLog({ job }: { job: JobSummary }) {
  const { text, add, box, onScroll } = useLogText()
  const [unreadable, setUnreadable] = React.useState(false)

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
        add(part.text)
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
  }, [job.id, add])

  return (
    <div className="flex flex-col gap-1.5">
      <LogBox ref={box} onScroll={onScroll} text={text} label={`Output of ${job.title}`} className="max-h-72">
        {text === null ? (
          <span className="inline-flex items-center gap-2">
            <LoaderOne />
            <LoaderFive text="Reading the output..." className="font-mono text-xs" />
          </span>
        ) : job.status === "running" ? (
          <span className="inline-flex items-center gap-2">
            <LoaderOne />
            <span>Waiting for the first line of output...</span>
          </span>
        ) : (
          "This command printed nothing."
        )}
      </LogBox>
      {unreadable && (
        <p role="status" className="text-sm">
          Cannot read the output right now. Trying again every few seconds.
        </p>
      )}
    </div>
  )
}
