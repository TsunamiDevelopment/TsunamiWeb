"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import Navbar from "@/components/navbar"
import Footer from "@/components/footer"

export function SiteChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const isPortal = ["/login", "/signup", "/portal", "/admin"].some(
    (path) => pathname === path || pathname?.startsWith(`${path}/`),
  )

  if (isPortal) return <>{children}</>

  return (
    <>
      <Navbar />
      <main>{children}</main>
      <Footer />
    </>
  )
}
