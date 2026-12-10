"use client"

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"
import { cn } from "cn"
import { motion } from "motion/react"
import * as React from "react"

type TabsContextValue = {
  activeValue: unknown
  layoutId: string
}

const TabsAnimationContext = React.createContext<TabsContextValue | null>(null)

function Tabs({ className, value, defaultValue, onValueChange, ...props }: TabsPrimitive.Root.Props) {
  const [uncontrolled, setUncontrolled] = React.useState<unknown>(defaultValue)
  const activeValue = value !== undefined ? value : uncontrolled
  const layoutId = React.useId()

  return (
    <TabsAnimationContext.Provider value={{ activeValue, layoutId }}>
      <TabsPrimitive.Root
        data-slot="tabs"
        value={value}
        defaultValue={defaultValue}
        onValueChange={(next, details) => {
          if (value === undefined) setUncontrolled(next)
          onValueChange?.(next, details)
        }}
        className={cn("flex flex-col gap-5", className)}
        {...props}
      />
    </TabsAnimationContext.Provider>
  )
}

function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg border bg-card/80 p-1 shadow-xs",
        className
      )}
      {...props}
    />
  )
}

function TabsTab({ className, value, children, ...props }: TabsPrimitive.Tab.Props) {
  const ctx = React.useContext(TabsAnimationContext)
  const active = ctx !== null && ctx.activeValue === value

  return (
    <TabsPrimitive.Tab
      data-slot="tabs-tab"
      value={value}
      className={cn(
        "relative inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 outline-none hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 data-active:text-asphalt-foreground [&_svg]:size-4",
        className
      )}
      {...props}
    >
      {active && ctx && (
        <motion.span
          aria-hidden
          layoutId={`tabs-pill-${ctx.layoutId}`}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
          className="absolute inset-0 rounded-md bg-asphalt shadow-xs dark:bg-asphalt-raised"
        />
      )}
      {active && ctx && (
        <motion.span
          aria-hidden
          layoutId={`tabs-line-${ctx.layoutId}`}
          transition={{ type: "spring", stiffness: 460, damping: 36 }}
          className="absolute inset-x-2.5 bottom-0.5 z-10 h-0.5 rounded-full bg-centerline"
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-1.5">{children}</span>
    </TabsPrimitive.Tab>
  )
}

function TabsPanel({ className, children, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel data-slot="tabs-panel" className={cn("outline-none", className)} {...props}>
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      >
        {children}
      </motion.div>
    </TabsPrimitive.Panel>
  )
}

export { Tabs, TabsList, TabsPanel, TabsTab }
