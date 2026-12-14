"use client"

import { Segmented } from "@/components/lanes/filters"
import { useLaneState } from "@/components/lanes/provider"
import type { Checkout } from "@/lib/lanes/logic"

const KEY = "semoss-lanes.checkout"
const OPTIONS: { value: Checkout; label: string }[] = [
  { value: "worktree", label: "Worktree" },
  { value: "clone", label: "Full clone" },
]

export function preferredCheckout(supported: boolean): Checkout {
  try {
    if (supported && localStorage.getItem(KEY) === "clone") return "clone"
  } catch {
    // Browser storage is optional.
  }
  return "worktree"
}

export function CheckoutChoice({ value, onChange }: { value: Checkout; onChange: (value: Checkout) => void }) {
  const { checkoutFlag } = useLaneState()
  if (!checkoutFlag && value === "worktree") {
    return <p className="text-sm text-muted-foreground">Git checkout uses worktrees. Update the lanes kit to enable full clones.</p>
  }

  function choose(next: Checkout) {
    onChange(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // The selection still applies to this lane.
    }
  }

  return (
    <div className="flex basis-full flex-col gap-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">Git checkout</span>
        <Segmented label="Git checkout" options={OPTIONS} value={value} onChange={choose} />
      </div>
      <p aria-live="polite" className="text-pretty text-muted-foreground">
        {!checkoutFlag
          ? "This kit cannot create full clones. Choose Worktree or update the kit."
          : value === "clone"
            ? "Uses more disk space. Branches stay separate, so this lane and your main folder can use the same branch name."
            : "Saves disk space by sharing Git history. Each branch can be open in only one folder at a time."}
      </p>
    </div>
  )
}
