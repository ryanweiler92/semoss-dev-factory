import type { Metadata } from "next"

import { LanesApp } from "@/components/lanes/lanes-app"

export const metadata: Metadata = {
  title: "SEMOSS Lanes",
  description: "Create, start and watch the extra SEMOSS servers on this Mac.",
}

export default function Page() {
  return <LanesApp />
}
