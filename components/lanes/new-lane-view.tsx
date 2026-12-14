"use client"

// The create page. ?issue=semoss-3431 fills it in from an issue; ?retry=<lane> brings back a create that failed.
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import * as React from "react"

import { preferredCheckout } from "@/components/lanes/checkout-choice"
import { readJson } from "@/components/lanes/filters"
import { refFromKey } from "@/components/lanes/issues-view"
import { PageHeader } from "@/components/lanes/lane-parts"
import { BLANK_DRAFT, type Draft, NewLaneForm } from "@/components/lanes/new-lane-form"
import { useLaneState, useLanes } from "@/components/lanes/provider"
import { LoaderFive, LoaderOne } from "@/components/ui/loader"
import { type Issue, issueDraft, issueName } from "@/lib/lanes/logic"

export function NewLaneView() {
  const state = useLaneState()
  const { lastDraft, setLastDraft, refresh } = useLanes()
  const router = useRouter()
  const params = useSearchParams()
  const issueRef = refFromKey(params.get("issue"))
  const retry = params.get("retry")
  const [blank] = React.useState(() => ({ ...BLANK_DRAFT, checkout: preferredCheckout(state.checkoutFlag) }))
  const [draft, setDraft] = React.useState<Draft | null>(() =>
    retry && lastDraft?.task === retry ? lastDraft : retry ? { ...blank, task: retry } : issueRef ? null : blank
  )
  const [problem, setProblem] = React.useState<string | null>(null)
  const issueUrl = issueRef ? `/api/issues/${issueRef.repo}/${issueRef.number}` : null

  React.useEffect(() => {
    if (!issueUrl) return
    let stopped = false
    readJson<Issue>(issueUrl)
      .then((issue) => {
        if (stopped) return
        setDraft((old) => old ?? { ...blank, ...issueDraft(issue), repos: [issue.repo], issue: { repo: issue.repo, number: issue.number, title: issue.title } })
      })
      .catch((error: Error) => {
        if (stopped) return
        setProblem(`Could not read the issue, so the form starts empty. ${error.message}`)
        setDraft((old) => old ?? blank)
      })
    return () => {
      stopped = true
    }
  }, [blank, issueUrl])

  const canCreate = state.toolFound && Boolean(state.setup.runtimeBase)
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="New lane">
        {draft?.issue
          ? "Filled in from the issue. Change anything before you create it."
          : "A second SEMOSS beside your main one: its own folders on a new branch, its own files, database and port."}
      </PageHeader>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {!canCreate ? (
        <p className="text-sm">
          Lanes cannot be made yet.{" "}
          <Link href="/setup" className="font-medium underline">
            Finish Setup first
          </Link>
          .
        </p>
      ) : draft ? (
        <NewLaneForm
          draft={draft}
          onDraft={setDraft}
          state={state}
          onCancel={() => router.push(draft.issue ? `/issues?open=${draft.issue.repo}-${draft.issue.number}` : "/")}
          onCreated={() => {
            setLastDraft(draft)
            refresh()
            router.push(`/lanes/${draft.task}`)
          }}
        />
      ) : (
        <div role="status" className="flex items-center gap-3 rounded-xl border bg-card p-5 text-sm">
          <LoaderOne />
          <LoaderFive text={`Reading ${issueRef ? issueName(issueRef) : "the issue"} from GitHub...`} />
        </div>
      )}
    </div>
  )
}
