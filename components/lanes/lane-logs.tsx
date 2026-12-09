"use client"

// A lane's server logs, followed the way a command's output is: a new read every second.
import { CheckIcon } from "lucide-react"
import * as React from "react"

import { CopyButton } from "@/components/lanes/bits"
import { LogBox, useLogText } from "@/components/lanes/job-output"
import type { Lane, LogPart } from "@/lib/lanes/logic"

type LogList = Pick<LogPart, "files" | "file">

const CUT_AT_START = "--- earlier lines are not shown here; they are in the file ---\n"
const CUT_LATER = "--- some lines were skipped here; they are in the file ---\n"

export function LaneLogs({ lane }: { lane: Lane }) {
  const group = React.useId()
  // null: the log the server lists first
  const [picked, setPicked] = React.useState<string | null>(null)
  const [list, setList] = React.useState<LogList | null>(null)
  const shown = list?.files.find((file) => file.name === picked) ?? list?.files.find((file) => file.name === list.file)
  const live = lane.state !== "stopped" || lane.job?.status === "running"

  return (
    <section aria-label={`Logs of ${lane.task}`} className="flex flex-col gap-2.5">
      {list === null ? (
        // keeps the box from jumping down when the list arrives
        <div className="h-8" />
      ) : (
        list.files.length > 0 && (
          <div role="radiogroup" aria-label={`Which log of ${lane.task} to show`} className="flex flex-wrap gap-1.5">
            {list.files.map((file) => (
              <label
                key={file.name}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-foreground/45 pr-3 pl-2 font-mono text-xs has-checked:border-primary has-checked:bg-secondary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground"
              >
                <input type="radio" name={group} className="peer sr-only" checked={file.name === shown?.name} onChange={() => setPicked(file.name)} />
                <span
                  aria-hidden
                  className="flex size-4 shrink-0 items-center justify-center rounded-full border border-foreground/45 text-transparent peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground"
                >
                  <CheckIcon className="size-3" strokeWidth={3} />
                </span>
                {file.name}
              </label>
            ))}
          </div>
        )
      )}

      <LogTail key={picked ?? ""} task={lane.task} file={picked} label={`Log ${shown?.name ?? ""} of ${lane.task}`} none={list?.files.length === 0} onList={setList} />

      {shown && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <p className="text-sm text-pretty text-muted-foreground">
            {live ? "New lines show up here within a second." : "This lane is stopped, so nothing new is being written."}
          </p>
          <CopyButton size="sm" text={shown.path} label="Copy the path of this log file">
            Copy path
          </CopyButton>
        </div>
      )}
    </section>
  )
}

/** Reads one log, from its last part on. Render it with a `key` per log, so each starts with an empty box. */
function LogTail({ task, file, label, none, onList }: { task: string; file: string | null; label: string; none: boolean; onList: (list: LogList) => void }) {
  const { text, add, box, onScroll } = useLogText()
  const [unreadable, setUnreadable] = React.useState(false)

  React.useEffect(() => {
    let stopped = false
    let name = file
    let next: number | null = null
    let again: ReturnType<typeof setTimeout> | undefined
    async function read() {
      let wait = 1000
      // nothing is read while the tab is hidden; back in view, the reader goes on from where it was
      if (!document.hidden) {
        try {
          const query = new URLSearchParams()
          if (name !== null) query.set("file", name)
          if (next !== null) query.set("from", String(next))
          const response = await fetch(`/api/logs/${task}?${query}`, { cache: "no-store" })
          if (!response.ok) throw new Error(String(response.status))
          const part = (await response.json()) as LogPart
          if (stopped) return
          setUnreadable(false)
          onList({ files: part.files, file: part.file })
          if (part.file !== null) {
            add((part.skipped ? (next === null ? CUT_AT_START : CUT_LATER) : "") + part.text)
            // from here on, keep to the log this turned out to be, even if the list's order changes
            name = part.file
            next = part.next
          }
        } catch {
          if (stopped) return
          setUnreadable(true)
          wait = 3000
        }
      }
      again = setTimeout(read, wait)
    }
    read()
    return () => {
      stopped = true
      clearTimeout(again)
    }
  }, [task, file, add, onList])

  if (none) return <p className="text-sm text-pretty">This lane has not written any logs yet. They show up here as soon as its server starts.</p>
  return (
    <div className="flex flex-col gap-1.5">
      <LogBox ref={box} onScroll={onScroll} text={text} label={label} className="h-[26rem] max-h-[70svh] min-h-32 resize-y">
        {text === null ? "Reading the log…" : "Nothing has been written to this log yet."}
      </LogBox>
      {unreadable && (
        <p role="status" className="text-sm">
          Cannot read the log right now. Trying again every few seconds.
        </p>
      )}
    </div>
  )
}
