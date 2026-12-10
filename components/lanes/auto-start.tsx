"use client"

// "Then start my agent": a lane made with this ticked gets the agent started by the page once its create command has finished.
// The wish is kept in this browser so a reload does not lose it.
import { TriangleAlertIcon, XIcon } from "lucide-react"
import * as React from "react"

import { readJson } from "@/components/lanes/filters"
import { LaunchPicker, launchNow, useLauncher } from "@/components/lanes/launch"
import { useLanes } from "@/components/lanes/provider"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { type Issue, type Pull, issuePrompt, reviewPrompt } from "@/lib/lanes/logic"

const KEY = "lanes.autostart"
const GIVE_UP_MS = 90 * 60 * 1000
// right after the click the lane or its command may not be in the state yet
const SETTLE_MS = 20 * 1000

type Pending = { task: string; at: number }
type Note = { task: string; text: string; bad: boolean }

const readPending = (): Pending[] => {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown
    return Array.isArray(found) ? found.filter((item): item is Pending => typeof item?.task === "string" && typeof item?.at === "number") : []
  } catch {
    return []
  }
}
const writePending = (list: Pending[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {}
}

/** Asks for the agent to be started in this lane once it is made. */
export function queueAgent(task: string) {
  writePending([...readPending().filter((item) => item.task !== task), { task, at: Date.now() }])
}

/** The "then start my agent" tick for a create form. Shows nothing when this machine cannot start an agent. */
export function AgentOption({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const launcher = useLauncher()
  const { found, agent, where } = launcher
  const desktop = where === "desktop" && found?.agents.find((option) => option.key === agent)?.desktop
  if (!found?.supported || !agent || !where) return null
  const noApp = where === "desktop" && !desktop
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-sm">
        <Checkbox checked={checked} onCheckedChange={onChange} />
        Then start my agent on it when the lane is ready
      </label>
      {checked && (
        <div className="ml-6 flex flex-col gap-1">
          <LaunchPicker launcher={launcher} />
          {noApp && <p className="text-sm text-destructive">That agent&apos;s desktop app is not installed. Pick a terminal.</p>}
        </div>
      )}
    </div>
  )
}

/** Watches the lanes and starts the queued agents. Lives in the shell, so it works from any page. */
export function AutoStart() {
  const { state } = useLanes()
  const [notes, setNotes] = React.useState<Note[]>([])
  const busy = React.useRef(new Set<string>())

  React.useEffect(() => {
    if (!state) return
    const pending = readPending()
    if (!pending.length) return
    const say = (task: string, text: string, bad: boolean) => setNotes((old) => [...old.filter((note) => note.task !== task), { task, text, bad }])
    const drop = (task: string) => writePending(readPending().filter((item) => item.task !== task))

    for (const item of pending) {
      if (busy.current.has(item.task)) continue
      const age = Date.now() - item.at
      const lane = state.lanes.find((other) => other.task === item.task)
      const job = lane?.job ?? state.strayJobs.find((other) => other.lane === item.task) ?? null
      if (age > GIVE_UP_MS) {
        drop(item.task)
        continue
      }
      if (job && job.status !== "running" && job.status !== "done") {
        drop(item.task)
        say(item.task, `Lane ${item.task} did not finish (${job.status}), so the agent was not started. Its command output is on the lane page.`, true)
        continue
      }
      if (!lane || job?.status === "running") continue
      if (!job && age < SETTLE_MS) continue
      if (lane.state === "starting" || lane.state === "unfinished" || lane.state === "unknown" || !lane.instructions) continue
      const link = lane.issue
      if (!link) {
        drop(item.task)
        continue
      }

      busy.current.add(item.task)
      drop(item.task)
      const instructions = lane.instructions
      const prompt = link.pr
        ? readJson<Pull>(`/api/pulls/${link.repo}/${link.number}`).then((pull) => reviewPrompt(pull, instructions))
        : readJson<Issue>(`/api/issues/${link.repo}/${link.number}`).then((issue) => issuePrompt(issue, item.task, instructions))
      prompt
        .then((text) => launchNow(item.task, text))
        .then((answer) =>
          say(item.task, answer.ok ? `Lane ${item.task} is ready and your agent was started. ${answer.note}` : `Lane ${item.task} is ready, but the agent did not start: ${answer.error}`, !answer.ok)
        )
        .catch((failed: Error) => say(item.task, `Lane ${item.task} is ready, but the agent did not start: ${failed.message}`, true))
        .finally(() => busy.current.delete(item.task))
    }
  }, [state])

  if (!notes.length) return null
  return (
    <div className="flex flex-col gap-2 px-4 pt-5 sm:px-8">
      {notes.map((note) => (
        <Alert key={note.task} variant={note.bad ? "destructive" : undefined} role="status">
          {note.bad && <TriangleAlertIcon aria-hidden />}
          <AlertTitle>{note.bad ? "Agent not started" : "Agent started"}</AlertTitle>
          <AlertDescription>{note.text}</AlertDescription>
          <Button variant="ghost" size="icon-sm" className="absolute top-2 right-2" aria-label="Dismiss" onClick={() => setNotes((old) => old.filter((other) => other !== note))}>
            <XIcon />
          </Button>
        </Alert>
      ))}
    </div>
  )
}
