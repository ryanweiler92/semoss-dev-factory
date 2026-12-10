"use client"

// Search the logs of several lanes at once: the same error on two branches, or which lane threw it.
import Link from "next/link"
import * as React from "react"

import { PageHeader } from "@/components/lanes/lane-parts"
import { LogSearch } from "@/components/lanes/log-search"
import { useLaneState } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"

export function LogsView() {
  const state = useLaneState()
  const tasks = state.lanes.map((lane) => lane.task)
  // null: every lane
  const [picked, setPicked] = React.useState<string[] | null>(null)
  const chosen = picked === null ? tasks : tasks.filter((task) => picked.includes(task))
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Logs">
        Search every log file of your lanes at once: catalina.out, semossLog.log, the access log and Redis. A result is a whole entry, so an error comes with its stack
        trace.
      </PageHeader>
      {tasks.length === 0 ? (
        <p className="text-sm">
          There are no lanes yet, so there are no logs to search.{" "}
          <Link href="/new" className="font-medium underline">
            Make a lane
          </Link>
        </p>
      ) : (
        <>
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <legend className="mb-2 text-sm font-medium">Lanes to search</legend>
            {tasks.map((task) => (
              <label key={task} className="flex items-center gap-2 font-mono text-sm">
                <Checkbox
                  checked={chosen.includes(task)}
                  onCheckedChange={(on) => setPicked(on ? [...chosen, task] : chosen.filter((other) => other !== task))}
                />
                {task}
              </label>
            ))}
            {picked !== null && chosen.length < tasks.length && (
              <Button size="xs" variant="ghost" onClick={() => setPicked(null)}>
                All lanes
              </Button>
            )}
          </fieldset>
          {chosen.length === 0 ? <p className="text-sm">Tick at least one lane to search.</p> : <LogSearch tasks={chosen} autoFocus />}
        </>
      )}
    </div>
  )
}
