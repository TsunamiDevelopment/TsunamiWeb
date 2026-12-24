import { ArrowRight, Code2, LifeBuoy, Palette, Server } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"

const principles = [
  [Palette, "Make the important things clear", "A website should help the right people understand what you do and what to do next."],
  [Code2, "Take care with the details", "Good work includes the parts visitors may never notice: responsive behavior, useful structure, and thoughtful testing."],
  [LifeBuoy, "Stay useful after launch", "A launch is a milestone, not the end of the relationship. Hosting, maintenance, and support can keep the site working for you."],
]

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-white">
      <section className="bg-slate-950 py-20 text-white sm:py-24"><div className="container mx-auto px-4"><div className="max-w-3xl"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">About Tsunami Development</p><h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">A personal, practical partner for getting your website right.</h1><p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">Tsunami Development helps small businesses, entrepreneurs, creators, and individuals bring ideas online without taking on every website responsibility themselves.</p></div></div></section>

      <section className="container mx-auto px-4 py-16 sm:py-20"><div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">The approach</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">You don't have to do it all yourself. We're here to make building your online presence easier.</h2></div><div className="space-y-5 text-lg leading-8 text-slate-600"><p>There is more to a useful website than putting pages online. Someone needs to make decisions about structure, content, design, behavior, testing, hosting, and what happens when something needs attention.</p><p>Our role is to make that process easier to understand and easier to manage. We listen to what you are trying to accomplish, build around that, and stay available for the work that follows.</p><p>You get a professional point of contact and a complete experience, while keeping your time focused on your business, your customers, or your next idea.</p></div></div></section>

      <section className="bg-slate-50 py-16 sm:py-20"><div className="container mx-auto px-4"><div className="grid gap-6 md:grid-cols-3">{principles.map(([Icon, title, text]) => { const PrincipleIcon = Icon as typeof Palette; return <article key={title as string} className="rounded-2xl border border-slate-200 bg-white p-7"><PrincipleIcon className="size-7 text-blue-600" aria-hidden="true" /><h3 className="mt-6 text-xl font-semibold text-slate-950">{title as string}</h3><p className="mt-3 leading-7 text-slate-600">{text as string}</p></article> })}</div></div></section>

      <section className="container mx-auto px-4 py-16 sm:py-20"><div className="mx-auto max-w-4xl rounded-2xl border border-blue-100 bg-blue-50 p-7 sm:p-10"><div className="flex flex-col gap-8 sm:flex-row sm:items-start"><Server className="size-8 shrink-0 text-blue-700" aria-hidden="true" /><div><h2 className="text-2xl font-semibold text-slate-950">A website is an ongoing business tool.</h2><p className="mt-3 max-w-2xl leading-7 text-slate-600">That is why our work can include the website itself, the hosting it runs on, and the support needed to keep it useful as your business changes.</p><Button asChild className="mt-6 bg-blue-700 text-white hover:bg-blue-800"><Link href="/contact">Talk through your project <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button></div></div></div></section>
    </div>
  )
}
