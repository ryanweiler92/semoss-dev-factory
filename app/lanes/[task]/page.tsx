import type { Metadata } from "next"
import { Suspense } from "react"

import { LaneView } from "@/components/lanes/lane-view"

export async function generateMetadata({ params }: { params: Promise<{ task: string }> }): Promise<Metadata> {
  return { title: (await params).task }
}

export default async function Page({ params }: { params: Promise<{ task: string }> }) {
  const { task } = await params
  return (
    <Suspense>
      <LaneView task={task} />
    </Suspense>
  )
}
