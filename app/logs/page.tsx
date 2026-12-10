import type { Metadata } from "next"

import { LogsView } from "@/components/lanes/logs-view"

export const metadata: Metadata = { title: "Logs" }

export default function Page() {
  return <LogsView />
}
