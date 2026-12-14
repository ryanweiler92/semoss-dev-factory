"use client"

import { ChevronRightIcon, TriangleAlertIcon } from "lucide-react"
import * as React from "react"

import { ExpandCollapse } from "@/components/lanes/motion-primitives"
import { Button } from "@/components/ui/button"
import { FieldDescription, FieldError, FieldLegend, FieldSet } from "@/components/ui/field"
import { LoaderOne } from "@/components/ui/loader"
import { DB_SETTING_LABELS, type DbPlanReport, type DbPlanRow, type DbSetting, dbSettingsFor } from "@/lib/lanes/logic"
import { cn } from "@/lib/utils"

// shown first; the rest fold under "Other app databases"
const MAIN_DBS = ["security", "localmaster", "modellogs", "auditlogs", "themes", "prompt", "notification", "collaboration", "collaboration2", "scheduler", "usertracking"]

const size = (row: DbPlanRow) =>
  row.kind === "h2" ? "file" : row.copyBytes === null ? "" : row.copyBytes === 0 ? "0" : `${Math.max(row.copyBytes / 1e6, 0.1).toFixed(1)} MB`

/** Loads the plan for the current choices; null while loading, "none" when the tool has no db-plan. */
export function useDbPlan(enabled: boolean, overrides: Record<string, DbSetting>, withRooms: boolean) {
  const [report, setReport] = React.useState<DbPlanReport | "none" | { error: string } | null>(null)
  const key = JSON.stringify(overrides)
  React.useEffect(() => {
    if (!enabled) return
    let stopped = false
    const query = new URLSearchParams({ plan: key, rooms: withRooms ? "1" : "0" })
    fetch(`/api/db-plan?${query}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({ error: String(response.status) }))
        if (!stopped) setReport(response.status === 404 ? "none" : body)
      })
      .catch((err) => !stopped && setReport({ error: String(err) }))
    return () => {
      stopped = true
    }
  }, [enabled, key, withRooms])
  return report
}

function Row({ row, onChange }: { row: DbPlanRow; onChange: (setting: DbSetting) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-3 py-1">
      <span className="truncate font-mono text-[13px]" title={`${row.engines} engine${row.engines === 1 ? "" : "s"}`}>
        {row.database}
      </span>
      <select
        aria-label={`${row.database} database`}
        className="h-8 rounded-md border bg-transparent px-2 text-sm"
        value={row.setting}
        onChange={(event) => onChange(event.target.value as DbSetting)}
      >
        {dbSettingsFor(row).map((setting) => (
          <option key={setting} value={setting}>
            {DB_SETTING_LABELS[setting]}
          </option>
        ))}
      </select>
      <span className="text-right text-sm tabular-nums text-muted-foreground">{size(row)}</span>
    </div>
  )
}

export function DbPlanFields({
  report,
  overrides,
  onChange,
}: {
  report: DbPlanReport | { error: string } | null
  overrides: Record<string, DbSetting>
  onChange: (overrides: Record<string, DbSetting>) => void
}) {
  const [showOther, setShowOther] = React.useState(false)
  const set = (database: string, setting: DbSetting) => onChange({ ...overrides, [database]: setting })
  if (report === null) {
    return (
      <FieldDescription className="inline-flex items-center gap-2">
        <LoaderOne />
        Reading the database plan...
      </FieldDescription>
    )
  }
  if ("error" in report) return <FieldError>Could not read the database plan: {report.error}</FieldError>

  const main = MAIN_DBS.map((name) => report.rows.find((row) => row.database === name)).filter((row) => row !== undefined)
  const other = report.rows.filter((row) => !MAIN_DBS.includes(row.database))
  const total = report.rows.reduce((sum, row) => sum + (row.copyBytes ?? 0), 0)

  return (
    <FieldSet>
      <FieldLegend>Databases</FieldLegend>
      <FieldDescription>
        What this lane&apos;s database gets, about {Math.round(total / 1e6)} MB to copy. Defaults come from LANE_DB_PLAN in lanes.env.
      </FieldDescription>
      <div className="flex flex-col">
        {main.map((row) => (
          <Row key={row.database} row={row} onChange={(setting) => set(row.database, setting)} />
        ))}
      </div>
      {other.length > 0 && (
        <div className="text-sm">
          <button
            type="button"
            aria-expanded={showOther}
            onClick={() => setShowOther((prev) => !prev)}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 font-medium transition-colors hover:text-foreground/80"
          >
            <ChevronRightIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform duration-150", showOther && "rotate-90")} />
            Other app databases ({other.length})
          </button>
          <ExpandCollapse open={showOther}>
            <div className="mt-2 flex flex-col">
              {other.map((row) => (
                <Row key={row.database} row={row} onChange={(setting) => set(row.database, setting)} />
              ))}
            </div>
          </ExpandCollapse>
        </div>
      )}
      {report.warnings.map((warning) => (
        <p key={warning} className="flex items-start gap-2 text-sm leading-normal text-pretty">
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-busy" />
          <span>{warning}</span>
        </p>
      ))}
      {report.errors.map((error) => (
        <FieldError key={error}>{error}</FieldError>
      ))}
      {Object.keys(overrides).length > 0 && (
        <Button type="button" variant="ghost" size="sm" className="w-fit" onClick={() => onChange({})}>
          Back to my defaults
        </Button>
      )}
    </FieldSet>
  )
}
