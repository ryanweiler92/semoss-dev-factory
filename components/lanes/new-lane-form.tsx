"use client"

import { CheckIcon, ChevronRightIcon, Loader2Icon, TriangleAlertIcon } from "lucide-react"
import { motion } from "motion/react"
import * as React from "react"

import { AgentOption, queueAgent } from "@/components/lanes/auto-start"
import { sendCommand } from "@/components/lanes/bits"
import { CheckoutChoice } from "@/components/lanes/checkout-choice"
import { DbPlanFields, useDbPlan } from "@/components/lanes/db-plan-fields"
import { SchedulerChoice } from "@/components/lanes/lane-parts"
import { ExpandCollapse, GlowCard } from "@/components/lanes/motion-primitives"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient"
import { Input } from "@/components/ui/input"
import { type Checkout, type ControllerState, type DbSetting, type IssueLink, REPO_KEYS, REPO_NAMES, type RepoKey, branchError, issueName, refError, taskError } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

export type Draft = {
  task: string
  /** empty = follow the lane name (lane/<name>) */
  branch: string
  mode: "full" | "ui-only"
  checkout: Checkout
  repos: RepoKey[]
  from: string
  fetch: boolean
  noRedis: boolean
  noScheduler: boolean
  // Older kits disable the scheduler unless explicitly enabled.
  withScheduler: boolean
  /** per-database choices over the lanes.env defaults */
  dbPlan: Record<string, DbSetting>
  /** the GitHub issue this lane is for, when it was started from one */
  issue?: IssueLink
}
export const BLANK_DRAFT: Draft = { task: "", branch: "", mode: "full", checkout: "worktree", repos: ["semoss"], from: "origin/dev", fetch: true, noRedis: false, noScheduler: false, withScheduler: false, dbPlan: {} }

const MODES = [
  { value: "full", title: "Full server", text: "Its own SEMOSS on its own port, with its own files and database." },
  { value: "ui-only", title: "UI only", text: "Just a SemossWeb folder. Its dev server talks to the main server." },
] as const

function Option({ checked, onChange, title, children }: { checked: boolean; onChange: (on: boolean) => void; title: string; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={onChange} />
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-pretty text-muted-foreground">{children}</span>
      </span>
    </label>
  )
}

function Caution({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 text-sm leading-normal text-pretty">
      <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-busy" />
      <span>{children}</span>
    </p>
  )
}

export function NewLaneForm({
  draft,
  onDraft,
  state,
  onCancel,
  onCreated,
}: {
  draft: Draft
  onDraft: (draft: Draft) => void
  state: ControllerState
  onCancel: () => void
  onCreated: () => void
}) {
  const id = React.useId()
  const [refs, setRefs] = React.useState<Record<RepoKey, string[]> | "failed" | null>(null)
  const [tried, setTried] = React.useState(false)
  const [sending, setSending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [thenAgent, setThenAgent] = React.useState(true)
  const [advancedOpen, setAdvancedOpen] = React.useState(false)
  const set = (change: Partial<Draft>) => onDraft({ ...draft, ...change })

  React.useEffect(() => {
    let stopped = false
    fetch("/api/refs")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((found) => !stopped && setRefs(found))
      .catch(() => !stopped && setRefs("failed"))
    return () => {
      stopped = true
    }
  }, [])

  const full = draft.mode === "full"
  const dbPlan = useDbPlan(full, draft.dbPlan ?? {}, false)
  const dbPlanBlocked = full && dbPlan !== null && dbPlan !== "none" && "errors" in dbPlan && dbPlan.errors.length > 0
  const showAdvanced = advancedOpen || dbPlanBlocked
  const repos: RepoKey[] = full ? REPO_KEYS.filter((key) => draft.repos.includes(key)) : ["web"]
  // the start point has to exist in every repo the lane builds or checks out
  const needed: RepoKey[] = !full ? ["web"] : repos.includes("web") ? ["semoss", "monolith", "web"] : ["semoss", "monolith"]
  const known = refs && refs !== "failed" ? refs : null
  const suggestions = known ? known[needed[0]].filter((ref) => needed.every((key) => known[key].includes(ref))) : []
  const branch = draft.branch || (draft.task ? `lane/${draft.task}` : "")
  const taken = draft.checkout === "worktree" && known && branch ? repos.filter((key) => known[key].includes(branch)).map((key) => REPO_NAMES[key]) : []

  const nameProblem = draft.task
    ? taskError(
        draft.task,
        state.lanes.map((lane) => lane.task)
      )
    : tried
      ? "Give the lane a name."
      : null
  const branchProblem =
    !repos.length || !branch
      ? null
      : (branchError(branch) ??
        (taken.length
          ? `${taken.join(" and ")} already ${taken.length > 1 ? "have" : "has"} a branch named ${branch}. Choose another name${state.checkoutFlag ? " or select Full clone" : ""}.`
          : null))
  const fromProblem = refError(draft.from)
  const fromUnknown = !fromProblem && known !== null && !suggestions.includes(draft.from)

  async function create(start: boolean) {
    setTried(true)
    const firstBad = !draft.task || nameProblem ? "name" : branchProblem ? "branch" : fromProblem ? "from" : null
    if (firstBad) return document.getElementById(`${id}-${firstBad}`)?.focus()
    if (dbPlanBlocked) return setProblem("Fix the database choices first.")
    setSending(true)
    const error = await sendCommand({
      action: "new",
      task: draft.task,
      mode: draft.mode,
      checkout: draft.checkout,
      repos,
      branch: repos.length && state.branchFlag ? branch : "",
      from: draft.from,
      fetch: draft.fetch,
      dbPlan: full && dbPlan !== "none" && Object.keys(draft.dbPlan ?? {}).length ? draft.dbPlan : undefined,
      redis: draft.noRedis ? false : undefined,
      noScheduler: state.syncConfigFlag && draft.noScheduler,
      withScheduler: !state.syncConfigFlag && draft.withScheduler,
      issue: draft.issue,
      start,
    })
    setSending(false)
    setProblem(error)
    if (!error) {
      if (thenAgent && draft.issue) queueAgent(draft.task)
      onCreated()
    }
  }

  return (
    <GlowCard variant="lanes">
      <form
        aria-labelledby={`${id}-title`}
        className="p-4 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault()
          create(full)
        }}
      >
        <FieldGroup>
          <h2 id={`${id}-title`} className="sr-only">
            New lane
          </h2>
          {draft.issue && (
            <p className="text-sm text-pretty">
              For issue <span className="font-mono text-[13px]">{issueName(draft.issue)}</span>
              {draft.issue.title && `: ${draft.issue.title}`}
            </p>
          )}

          <Field data-invalid={nameProblem ? true : undefined}>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input
              id={`${id}-name`}
              className="max-w-xs font-mono"
              autoFocus
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="fix-login"
              value={draft.task}
              aria-invalid={nameProblem ? true : undefined}
              aria-describedby={`${id}-name-help`}
              onChange={(event) => set({ task: event.target.value })}
            />
            <div id={`${id}-name-help`}>
              {nameProblem ? <FieldError>{nameProblem}</FieldError> : <FieldDescription>Short and lowercase. It names the lane&apos;s folder, database and web address.</FieldDescription>}
            </div>
          </Field>

          <FieldSet>
            <FieldLegend>Type</FieldLegend>
            <div className="grid gap-3 sm:grid-cols-2">
              {MODES.map((mode) => {
                const selected = draft.mode === mode.value
                return (
                  <label
                    key={mode.value}
                    className={cn(
                      "relative flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground",
                      selected ? "border-foreground/60 bg-secondary/80" : "border-foreground/25 hover:border-foreground/45"
                    )}
                  >
                    <input type="radio" name={`${id}-mode`} className="peer sr-only" checked={selected} onChange={() => set({ mode: mode.value })} />
                    {selected && (
                      <motion.span
                        aria-hidden
                        layoutId={`mode-accent-${id}`}
                        transition={{ type: "spring", stiffness: 460, damping: 36 }}
                        className="absolute inset-x-3 top-0 h-0.5 rounded-b-full bg-centerline"
                      />
                    )}
                    <span
                      aria-hidden
                      className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full border border-foreground/45 text-transparent transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground"
                    >
                      <CheckIcon className="size-3" strokeWidth={3} />
                    </span>
                    <span className="flex flex-col gap-0.5 text-sm">
                      <span className="font-medium">{mode.title}</span>
                      <span className="text-pretty text-foreground/75">{mode.text}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </FieldSet>

          <FieldSet>
            <FieldLegend>Code you will edit</FieldLegend>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {REPO_KEYS.map((key) => (
                <label key={key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox
                    checked={repos.includes(key)}
                    disabled={!full}
                    onCheckedChange={(on) => set({ repos: on ? [...draft.repos, key] : draft.repos.filter((other) => other !== key) })}
                  />
                  {REPO_NAMES[key]}
                </label>
              ))}
            </div>
            <FieldDescription>
              {full
                ? "Each ticked repo gets its own folder on a new branch. Unticked, Semoss and Monolith are built as they are at the start point, and the lane shows the main server's UI."
                : "A UI-only lane has a SemossWeb folder and nothing else."}
            </FieldDescription>
          </FieldSet>

          <CheckoutChoice value={draft.checkout} onChange={(checkout) => set({ checkout })} />

          <div className="grid items-start gap-6 sm:grid-cols-2">
            <Field data-invalid={branchProblem ? true : undefined} data-disabled={!repos.length || !state.branchFlag}>
              <FieldLabel htmlFor={`${id}-branch`}>Branch name</FieldLabel>
              <Input
                id={`${id}-branch`}
                className="font-mono"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="lane/<name>"
                disabled={!repos.length || !state.branchFlag}
                value={repos.length ? branch : ""}
                aria-invalid={branchProblem ? true : undefined}
                aria-describedby={`${id}-branch-help`}
                onChange={(event) => set({ branch: event.target.value })}
              />
              <div id={`${id}-branch-help`}>
                {branchProblem ? (
                  <FieldError>{branchProblem}</FieldError>
                ) : (
                  <FieldDescription>
                    {!repos.length
                      ? "Tick a repo above to get a branch."
                      : !state.branchFlag
                        ? "This copy of the lane tool cannot name branches; it always uses this one."
                        : draft.checkout === "clone"
                          ? "Created at the start point, even if another folder uses this name."
                          : "Made new in each ticked repo, at the start point."}
                  </FieldDescription>
                )}
              </div>
            </Field>

            <Field data-invalid={tried && fromProblem ? true : undefined}>
              <FieldLabel htmlFor={`${id}-from`}>Start from</FieldLabel>
              <Input
                id={`${id}-from`}
                className="font-mono"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                list={`${id}-refs`}
                value={draft.from}
                aria-invalid={tried && fromProblem ? true : undefined}
                aria-describedby={`${id}-from-help`}
                onChange={(event) => set({ from: event.target.value })}
              />
              <datalist id={`${id}-refs`}>
                {suggestions.map((ref) => (
                  <option key={ref} value={ref} />
                ))}
              </datalist>
              <div id={`${id}-from-help`}>
                {tried && fromProblem ? (
                  <FieldError>{fromProblem}</FieldError>
                ) : (
                  <FieldDescription>
                    {refs === null
                      ? "Reading the branch list..."
                      : refs === "failed"
                        ? "The branch list could not be read, so there are no suggestions. Type the branch, tag or commit."
                        : "A branch, tag or commit. Suggestions are the branches every repo of this lane has."}
                  </FieldDescription>
                )}
              </div>
            </Field>
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={draft.fetch} onCheckedChange={(on) => set({ fetch: on })} />
              Fetch from origin first, so the start point is up to date
            </label>
            {fromUnknown && (
              <Caution>
                <span className="font-mono text-[13px]">{draft.from}</span> is not a branch that {needed.map((key) => REPO_NAMES[key]).join(" and ")} {needed.length > 2 ? "all have" : needed.length > 1 ? "both have" : "has"} right now. A tag
                or commit is fine, and fetching may bring a new branch in. Otherwise creating the lane stops there.
              </Caution>
            )}
          </div>

          {full && (
            <div className="text-sm">
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setAdvancedOpen((prev) => !prev)}
                className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-md font-medium transition-colors hover:text-foreground/80"
              >
                <ChevronRightIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform duration-150", showAdvanced && "rotate-90")} />
                {state.syncConfigFlag ? "Database and Redis" : "Database, Redis and scheduler"}{dbPlanBlocked ? " (needs a fix)" : ""}
              </button>
              <ExpandCollapse open={showAdvanced}>
                <div className="mt-4 flex flex-col gap-4">
                  {dbPlan !== "none" && <DbPlanFields report={dbPlan} overrides={draft.dbPlan ?? {}} onChange={(next) => set({ dbPlan: next })} />}
                  <Option checked={draft.noRedis} onChange={(on) => set({ noRedis: on })} title="Disable Redis in this lane">
                    {state.syncConfigFlag ? "By default, the lane runs its own Redis when main has Redis enabled." : "Only for work that does not need Redis."}
                  </Option>
                  {!state.syncConfigFlag && (
                    <Option checked={draft.withScheduler} onChange={(on) => set({ withScheduler: on })} title="Run scheduled jobs in this lane">
                      This older kit disables scheduling by default. Enabling it can run copied jobs twice.
                    </Option>
                  )}
                </div>
              </ExpandCollapse>
            </div>
          )}

          {full && state.syncConfigFlag && <SchedulerChoice checked={draft.noScheduler} onChange={(off) => set({ noScheduler: off })} />}

          {full && !state.setup.postgres.ok && (
            <Caution>Postgres did not answer just now ({state.setup.postgres.error}). A lane with its own database needs Postgres running.</Caution>
          )}

          {problem && (
            <Alert variant="destructive">
              <TriangleAlertIcon aria-hidden />
              <AlertTitle>The lane was not created</AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-3">
            {draft.issue && <AgentOption checked={thenAgent} onChange={setThenAgent} />}
            <div className="flex flex-wrap items-center gap-2">
              <HoverBorderGradient type="submit" disabled={sending || dbPlanBlocked} className="h-9 px-4">
                {sending && <Loader2Icon aria-hidden className="animate-spin" />}
                {full ? "Create and start" : "Create"}
              </HoverBorderGradient>
              {full && (
                <Button type="button" variant="outline" size="lg" disabled={sending || dbPlanBlocked} onClick={() => create(false)}>
                  Create only
                </Button>
              )}
              <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
                Cancel
              </Button>
            </div>
            {full && <FieldDescription>Creating a full lane builds SEMOSS, which takes a few minutes. Its output shows here while it runs.</FieldDescription>}
          </div>
        </FieldGroup>
      </form>
    </GlowCard>
  )
}
