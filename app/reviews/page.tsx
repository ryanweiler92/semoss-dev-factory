import type { Metadata } from "next"
import { Suspense } from "react"

import { ReviewsView } from "@/components/lanes/reviews-view"

export const metadata: Metadata = { title: "Reviews" }

export default function Page() {
  return (
    <Suspense>
      <ReviewsView />
    </Suspense>
  )
}
