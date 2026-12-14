"use client"

// Search the logs of several lanes at once: the same error on two branches, or which lane threw it.
import * as React from "react"

import { Segmented } from "@/components/lanes/filters"
import { LaneLogs } from "@/components/lanes/lane-logs"
import { PageHeader } from "@/components/lanes/lane-parts"
import { LogSearch } from "@/components/lanes/log-search"
import { useLaneState } from "@/components/lanes/provider"
import type { ControllerState, Lane } from "@/lib/lanes/logic"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"

// "main" is the main server's own logs (read-only; no lane can have that name)
const MAIN = "main"
const labelOf = (task: string) => (task === MAIN ? "Main server" : task)

/** The main server dressed as a lane, for the log views, which only need its name and whether it is running. */
const mainLane = (state: ControllerState): Lane => ({
  task: MAIN, mode: "full", checkout: "worktree", state: state.mainUp ? "ready" : "stopped", slot: null, db: "", dbShared: true, redis: false, scheduler: false, createdAt: "", dir: "",
  repos: [], links: [], servesMainWeb: false, job: null, instructions: null, issue: null,
})

/** Follow one lane's logs as they are written (the same view as the lane's own Logs tab). */
function WatchLive() {
  const state = useLaneState()
  // running lanes first: that is where something is being written
  const lanes = [mainLane(state), ...state.lanes].sort((a, b) => Number(b.state === "ready" || b.state === "starting") - Number(a.state === "ready" || a.state === "starting"))
  const [picked, setPicked] = React.useState<string | null>(null)
  const lane = lanes.find((other) => other.task === picked) ?? lanes[0]
  if (!lane) return null
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Lane</span>
        <Segmented
          label="Which lane to watch"
          value={lane.task}
          options={lanes.map((other) => ({ value: other.task, label: other.state === "ready" ? `${labelOf(other.task)} (running)` : labelOf(other.task) }))}
          onChange={setPicked}
        />
      </div>
      <LaneLogs key={lane.task} lane={lane} />
    </div>
  )
}

export function LogsView() {
  const state = useLaneState()
  const tasks = [MAIN, ...state.lanes.map((lane) => lane.task)]
  const [mode, setMode] = React.useState<"search" | "live">("search")
  // null: every lane
  const [picked, setPicked] = React.useState<string[] | null>(null)
  const chosen = picked === null ? tasks : tasks.filter((task) => picked.includes(task))
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Logs">
        Search every log file of your lanes and the main server at once, or watch one of them as it is written: catalina.out, semossLog.log, the access log and Redis. A search
        result is a whole entry, so an error comes with its stack trace.
      </PageHeader>
      {(
        <div>
          <Segmented
            label="What to do with the logs"
            value={mode}
            options={[
              { value: "search", label: "Search all lanes" },
              { value: "live", label: "Watch one live" },
            ]}
            onChange={setMode}
          />
        </div>
      )}
      {mode === "live" ? (
        <WatchLive />
      ) : (
        <>
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <legend className="mb-2 text-sm font-medium">Logs to search</legend>
            {tasks.map((task) => (
              <label key={task} className="flex items-center gap-2 font-mono text-sm">
                <Checkbox
                  checked={chosen.includes(task)}
                  onCheckedChange={(on) => setPicked(on ? [...chosen, task] : chosen.filter((other) => other !== task))}
                />
                {labelOf(task)}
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
