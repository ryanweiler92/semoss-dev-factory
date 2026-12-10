"use client"

// The two things every lane starts from, and where this page looks for the tool.
import * as React from "react"

import { CopyButton, ago, sendCommand, useNow } from "@/components/lanes/bits"
import { JobPanel } from "@/components/lanes/job-output"
import { LauncherSetup } from "@/components/lanes/launch"
import { PageHeader } from "@/components/lanes/lane-parts"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import { Button } from "@/components/ui/button"
import { type JobSummary, MAIN_PORT } from "@/lib/lanes/logic"

function SetupRow({
  title,
  action,
  label,
  blocked,
  job,
  primary,
  children,
}: {
  title: string
  action: "setup-runtime-base" | "setup-template-db"
  label: string
  /** why the button cannot be used right now */
  blocked?: string | false
  job: JobSummary | null
  primary?: boolean
  children: React.ReactNode
}) {
  const now = useNow()
  const { refresh } = useLanes()
  const [sending, setSending] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const running = job?.status === "running"
  // a run that went wrong stays in view for a quarter of an hour; one that went well shows in the text
  const showJob = job && (running || (job.status !== "done" && now - Date.parse(job.endedAt ?? job.startedAt) < 15 * 60_000))

  async function run() {
    setSending(true)
    setError(await sendCommand({ action }))
    setSending(false)
    refresh()
  }

  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-4 p-4">
        <div className="flex max-w-[64ch] flex-col gap-1 text-sm">
          <h2 className="text-base font-semibold">{title}</h2>
          <p className="text-pretty text-muted-foreground">{children}</p>
          {blocked && <p className="text-pretty">{blocked}</p>}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button variant={primary ? "default" : "outline"} disabled={sending || running || Boolean(blocked)} onClick={run}>
          {label}
        </Button>
      </div>
      {showJob && (
        <div className="border-t">
          <JobPanel key={job.id} job={job} />
        </div>
      )}
    </section>
  )
}

export function SetupView() {
  const state = useLaneState()
  const now = useNow()
  const { runtimeBase, postgres, runtimeBaseJob, templateJob } = state.setup
  const mainUp = state.mainUp && `The main server is running on port ${MAIN_PORT}. Stop it first, so the copy is not taken while it writes.`
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title="Setup">Every new lane starts from two copies of the main server. This is also where you choose how agents start.</PageHeader>
      <SetupRow
        title="Runtime base"
        action="setup-runtime-base"
        label={runtimeBase ? "Refresh" : "Make runtime base"}
        primary={!runtimeBase}
        blocked={mainUp}
        job={runtimeBaseJob}
      >
        {runtimeBase
          ? `The copy of the main server's files that lanes start from. Made ${ago(runtimeBase, now) || "earlier"}.`
          : "Not made yet. It is the copy of the main server's files that every new lane starts from, so no lane can be made without it."}
      </SetupRow>
      <SetupRow title="Template database" action="setup-template-db" label={postgres.template ? "Rebuild" : "Make template database"} job={templateJob}>
        {!postgres.ok
          ? `Postgres did not answer: ${postgres.error}`
          : postgres.template
            ? "Made. New lanes copy their databases from it. Rebuild it when new lanes should start from the main database as it is now."
            : "Not made yet. Lanes work without it, but each new lane then copies the main database the slow way."}
      </SetupRow>
      <LauncherSetup />
      <section className="flex flex-col gap-2 rounded-lg border bg-card p-4 text-sm">
        <h2 className="text-base font-semibold">Where things are</h2>
        <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">Lanes folder</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-[13px]">{state.root}</span>
            <CopyButton className="-my-1" text={state.root} label="Copy the path of the lanes folder" />
          </dd>
          <dt className="text-muted-foreground">Lane tool</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <span className="truncate font-mono text-[13px]">{state.cli}</span>
            <CopyButton className="-my-1" text={state.cli} label="Copy the path of semoss-env" />
          </dd>
          <dt className="text-muted-foreground">Settings</dt>
          <dd className="font-mono text-[13px] wrap-anywhere">{state.root}/lanes.env</dd>
        </dl>
      </section>
    </div>
  )
}
