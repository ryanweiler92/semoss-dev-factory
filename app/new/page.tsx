import type { Metadata } from "next"
import { Suspense } from "react"

import { NewLaneView } from "@/components/lanes/new-lane-view"

export const metadata: Metadata = { title: "New lane" }

export default function Page() {
  return (
    <Suspense>
      <NewLaneView />
    </Suspense>
  )
}
