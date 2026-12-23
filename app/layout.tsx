import type React from "react"
import type { Metadata } from "next"
import { Inter } from "next/font/google"

import { SiteChrome } from "@/components/site-chrome"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"

import "./globals.css"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  title: { default: "Tsunami Development", template: "%s | Tsunami Development" },
  description: "Premium web design, managed hosting, and a secure client portal for project updates and invoices.",
  icons: [
    {
      rel: "icon",
      url: "/assets/img/Tsunami.png",
      type: "image/png",
    },
  ],
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="bg-background" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          <SiteChrome>{children}</SiteChrome>
          <Toaster position="top-right" duration={6000} />
        </ThemeProvider>
      </body>
    </html>
  )
}
