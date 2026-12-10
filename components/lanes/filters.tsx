"use client"

// Pieces the list pages share: a segmented choice, a search box, a JSON read, and a button that copies a prompt.
import { CheckIcon, CopyIcon, SearchIcon } from "lucide-react"
import { motion } from "motion/react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatefulButton } from "@/components/ui/stateful-button"
import { type Block, type Inline, markdown } from "@/lib/lanes/markdown"
import { cn } from "@/lib/utils"

export async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" })
  const body = await response.json().catch(() => ({ error: `The server answered ${response.status}.` }))
  if (!response.ok) throw new Error(body.error ?? `The server answered ${response.status}.`)
  return body as T
}

/** The answer for one URL (null: nothing to read). An answer for an older URL counts as loading. */
export function useJson<T>(url: string | null): { data: T | null; error: string | null; loading: boolean } {
  const [answer, setAnswer] = React.useState<{ url: string; data: T | null; error: string | null } | null>(null)
  React.useEffect(() => {
    if (!url) return
    let stopped = false
    readJson<T>(url)
      .then((data) => !stopped && setAnswer({ url, data, error: null }))
      .catch((error: Error) => !stopped && setAnswer({ url, data: null, error: error.message }))
    return () => {
      stopped = true
    }
  }, [url])
  const current = url && answer?.url === url ? answer : null
  return { data: current?.data ?? null, error: current?.error ?? null, loading: url !== null && current === null }
}

/** Radio buttons drawn as one segmented bar with an Aceternity spring-sliding active pill. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  const name = React.useId()
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex shrink-0 rounded-lg border bg-card p-0.5 shadow-xs">
      {options.map((option) => {
        const active = value === option.value
        return (
          <label key={option.value} className="relative cursor-pointer">
            <input type="radio" name={name} className="peer sr-only" checked={active} onChange={() => onChange(option.value)} />
            {active && (
              <motion.span
                aria-hidden
                layoutId={`segmented-pill-${name}`}
                transition={{ type: "spring", stiffness: 480, damping: 36 }}
                className="absolute inset-0 rounded-[6px] bg-asphalt shadow-xs dark:bg-foreground"
              />
            )}
            <span
              className={cn(
                "relative z-10 flex h-7 items-center rounded-[6px] px-2.5 text-sm whitespace-nowrap transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-1 peer-focus-visible:outline-foreground",
                active ? "font-medium text-asphalt-foreground dark:text-background" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option.label}
            </span>
          </label>
        )
      })}
    </div>
  )
}

export function SearchBox({ label, onSearch, className }: { label: string; onSearch: (text: string) => void; className?: string }) {
  const [typed, setTyped] = React.useState("")
  return (
    <form
      role="search"
      className={cn("flex min-w-0 items-center gap-1", className)}
      onSubmit={(event) => {
        event.preventDefault()
        onSearch(typed.trim())
      }}
    >
      <Input aria-label={label} className="h-8" placeholder="Search, then Enter" value={typed} onChange={(event) => setTyped(event.target.value)} />
      <Button type="submit" variant="ghost" size="icon-sm" aria-label="Search">
        <SearchIcon />
      </Button>
    </form>
  )
}

/** Builds a prompt when clicked (it may read GitHub first) and copies it with stateful motion feedback. */
export function PromptButton({
  build,
  children,
  title,
  variant = "outline",
}: {
  build: () => Promise<string>
  children: React.ReactNode
  title: string
  variant?: "outline" | "default"
}) {
  const [result, setResult] = React.useState<"loading" | "copied" | "failed" | null>(null)
  const [problem, setProblem] = React.useState<string | null>(null)
  const resetRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    return () => {
      if (resetRef.current) clearTimeout(resetRef.current)
    }
  }, [])

  async function copy() {
    if (resetRef.current) clearTimeout(resetRef.current)
    setProblem(null)
    setResult("loading")
    const text = build()
    try {
      // handing the clipboard a promise keeps the click's permission while GitHub answers
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write)
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) })])
      else await navigator.clipboard.writeText(await text)
      setResult("copied")
    } catch {
      setResult("failed")
      setProblem(await text.then(() => "The browser did not allow copying.", (failed: Error) => `Could not read it from GitHub. ${failed.message}`))
    }
    resetRef.current = setTimeout(() => setResult(null), 2000)
  }

  const status = result === "loading" ? "loading" : result === "copied" ? "success" : "idle"

  return (
    <>
      <StatefulButton variant={variant} status={status} icon={<CopyIcon />} title={title} onClick={copy}>
        {result === "copied" ? "Copied" : result === "failed" ? "Could not copy" : children}
      </StatefulButton>
      {problem && (
        <p role="alert" className="basis-full text-sm text-destructive">
          {problem}
        </p>
      )}
    </>
  )
}

function Inlines({ items }: { items: Inline[] }) {
  return items.map((part, index) => {
    switch (part.kind) {
      case "text":
        return <React.Fragment key={index}>{part.text}</React.Fragment>
      case "code":
        return (
          <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
            {part.text}
          </code>
        )
      case "bold":
        return (
          <strong key={index}>
            <Inlines items={part.items} />
          </strong>
        )
      case "italic":
        return (
          <em key={index}>
            <Inlines items={part.items} />
          </em>
        )
      case "link":
        return (
          <a key={index} href={part.href} target="_blank" rel="noreferrer noopener" className="underline underline-offset-2">
            <Inlines items={part.items} />
          </a>
        )
    }
  })
}

function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((block, index) => {
    switch (block.kind) {
      case "heading":
        return (
          <p key={index} className={cn("mt-2 font-semibold first:mt-0", block.level <= 2 ? "text-base" : "text-sm")}>
            <Inlines items={block.items} />
          </p>
        )
      case "paragraph":
        return (
          <p key={index} className="text-pretty whitespace-pre-line">
            <Inlines items={block.items} />
          </p>
        )
      case "code":
        return (
          <pre key={index} className="overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-xs leading-5">
            {block.text}
          </pre>
        )
      case "quote":
        return (
          <div key={index} className="flex flex-col gap-2 border-l-2 pl-3 text-muted-foreground">
            <Blocks blocks={block.blocks} />
          </div>
        )
      case "rule":
        return <hr key={index} className="my-1" />
      case "list": {
        const List = block.ordered ? "ol" : "ul"
        return (
          <List key={index} className={cn("flex flex-col gap-1 pl-5", block.ordered ? "list-decimal" : "list-disc")}>
            {block.items.map((item, at) => (
              <li key={at} className={cn("text-pretty", item.checked !== null && "list-none")}>
                {item.checked !== null && (
                  <span
                    role="img"
                    aria-label={item.checked ? "done" : "not done"}
                    className={cn("mr-2 -ml-5 inline-flex size-3.5 translate-y-0.5 items-center justify-center rounded-[3px] border", item.checked ? "border-foreground bg-foreground text-background" : "border-foreground/50")}
                  >
                    {item.checked && <CheckIcon aria-hidden className="size-3" strokeWidth={3} />}
                  </span>
                )}
                <Inlines items={item.items} />
              </li>
            ))}
          </List>
        )
      }
    }
  })
}

/** Text written on GitHub, drawn from its markdown. Nothing in it can run: links are plain http(s) anchors, HTML stays text. */
export function GithubText({ text, className }: { text: string; className?: string }) {
  const blocks = React.useMemo(() => markdown(text), [text])
  return (
    <div className={cn("flex flex-col gap-3 text-sm leading-6 break-words", className)}>
      {blocks.length ? <Blocks blocks={blocks} /> : <p className="text-muted-foreground">No description.</p>}
    </div>
  )
}

export function Label({ children, tone }: { children: React.ReactNode; tone?: "busy" | "ready" | "problem" }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded border px-1.5 text-xs whitespace-nowrap",
        tone === "busy" && "border-busy/60 bg-busy/15",
        tone === "ready" && "border-ready/60 bg-ready/15",
        tone === "problem" && "border-destructive/60 bg-destructive/10 text-destructive"
      )}
    >
      {children}
    </span>
  )
}
