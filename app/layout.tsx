import type React from "react"
import type { Metadata } from "next"
import { Inter } from "next/font/google"

import { SiteChrome } from "@/components/site-chrome"
import { ThemeProvider } from "@/components/theme-provider"
import { Toaster } from "@/components/ui/sonner"

import "./globals.css"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  metadataBase: new URL("https://tsunamidev.org"),
  title: { default: "Tsunami Development", template: "%s | Tsunami Development" },
  description: "Tsunami Development designs, builds, hosts, and supports websites for small businesses, entrepreneurs, creators, and growing ideas.",
  openGraph: {
    title: "Tsunami Development | Websites without the extra responsibility",
    description: "Web design, development, hosting, and practical support for people building something worth sharing.",
    url: "https://tsunamidev.org",
    siteName: "Tsunami Development",
    type: "website",
    images: [{ url: "/assets/img/Tsunami-Trans.png", alt: "Tsunami Development" }],
  },
  twitter: {
    card: "summary",
    title: "Tsunami Development",
    description: "Web design, development, hosting, and practical support.",
    images: ["/assets/img/Tsunami-Trans.png"],
  },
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
