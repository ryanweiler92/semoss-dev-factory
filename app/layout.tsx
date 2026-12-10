import type { Metadata } from "next"
import { Overpass, Overpass_Mono } from "next/font/google"

import "./globals.css"
import { AppShell } from "@/components/lanes/shell"
import { LanesProvider } from "@/components/lanes/provider"
import { ThemeProvider } from "@/components/theme-provider"
import { cn } from "@/lib/utils"

// Overpass comes from the US highway sign lettering, which suits a page about lanes and ports
const sans = Overpass({ subsets: ["latin"], variable: "--font-sans" })
const mono = Overpass_Mono({ subsets: ["latin"], variable: "--font-mono" })

export const metadata: Metadata = {
  title: { default: "SEMOSS Lanes", template: "%s - SEMOSS Lanes" },
  description: "Run, test and review several SEMOSS branches side by side on this Mac.",
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("antialiased", sans.variable, mono.variable, "font-sans")}>
      <body>
        <ThemeProvider>
          <LanesProvider>
            <AppShell>{children}</AppShell>
          </LanesProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
