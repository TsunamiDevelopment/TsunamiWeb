"use client"

import { Gift, X } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"
import { CHRISTMAS_SALE, isChristmasSaleActive } from "@/lib/christmas-sale"

const DISMISS_KEY = "tsunami-christmas-sale-dismissed"

export function ChristmasSaleBanner() {
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setDismissed(window.localStorage.getItem(DISMISS_KEY) === "true")
  }, [])

  function dismiss() {
    window.localStorage.setItem(DISMISS_KEY, "true")
    setDismissed(true)
  }

  if (dismissed || !isChristmasSaleActive()) return null

  return (
    <div className="relative border-b border-sky-400/20 bg-slate-950 text-white" role="region" aria-label="Christmas Special promotion">
      <div className="container mx-auto flex items-center gap-3 px-4 py-2.5 pr-12 sm:px-6 sm:py-3 lg:gap-4 lg:pr-14">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-emerald-300/30 bg-emerald-300/10 text-emerald-300" aria-hidden="true">
          <Gift className="size-4" />
        </span>
        <div className="min-w-0 flex-1 text-sm leading-5">
          <p className="font-semibold text-white">Christmas Special <span className="text-sky-300">—</span> Give Your Business a Fresh Start.</p>
          <p className="text-slate-300">40% off static sites · 20% off custom sites · Inquire by {CHRISTMAS_SALE.endDateLabel}.</p>
        </div>
        <Link href="/contact" className="hidden shrink-0 rounded-md bg-sky-400 px-3 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-300 sm:inline-flex">
          Inquire today
        </Link>
        <button type="button" onClick={dismiss} className="absolute right-3 top-1/2 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 sm:right-4" aria-label="Dismiss Christmas Special promotion">
          <X className="size-4" />
        </button>
      </div>
    </div>
  )
}
