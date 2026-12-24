import { ArrowRight, Archive, ExternalLink, Globe2, Server } from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"

const projects = [
  {
    name: "Wanner Lawn Care Services",
    category: "Business website",
    status: "Verified Business",
    image: "/assets/img/wls.png",
    description: "A clean, professional website for a local landscaping and property maintenance business, showcasing its services and completed projects.",
    href: "https://wannerlawncareservices.com",
    icon: Globe2,
  },
  {
    name: "MultiEgg",
    category: "Technical project",
    status: "Project site",
    image: "/assets/img/multiegg.png",
    description: "A Pterodactyl project built around managing multiple game server configurations in one place.",
    href: "https://multiegg.tsunamidev.org",
    icon: Server,
  },
  {
    name: "CreateNow",
    category: "Archived project",
    status: "No longer active",
    image: "/assets/img/createnow.png",
    description: "A game server management project designed to help small groups launch and manage Minecraft servers.",
    href: null,
    icon: Archive,
  },
]

export default function ProjectsPage() {
  return (
    <div className="min-h-screen bg-white">
      <section className="bg-slate-950 py-20 text-white sm:py-24">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">Selected work and projects</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Work that gives an idea somewhere to go.</h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">Here are a few business and technical projects connected to Tsunami Development. Each one has a different purpose, audience, and set of practical constraints.</p>
          </div>
        </div>
      </section>

      <section className="container mx-auto px-4 py-16 sm:py-20">
        <div className="grid gap-6 lg:grid-cols-3">
          {projects.map(({ name, category, status, image, description, href, icon: Icon }) => (
            <article key={name} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-blue-200 hover:shadow-xl hover:shadow-blue-950/10">
              <div className="relative flex aspect-[16/9] items-center justify-center overflow-hidden bg-gradient-to-br from-slate-100 via-white to-blue-50 p-8 sm:p-10">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(59,130,246,0.12),transparent_55%)]" />
                <img src={image} alt={`${name} logo`} className="relative max-h-full max-w-[13rem] object-contain drop-shadow-md transition-transform duration-300 group-hover:scale-105" />
              </div>
              <div className="flex flex-1 flex-col p-6 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="font-medium text-blue-700">{category}</span><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{status}</span></div>
                <h2 className="mt-5 text-2xl font-semibold tracking-tight text-slate-950">{name}</h2>
                <p className="mt-4 flex-1 leading-7 text-slate-600">{description}</p>
                <div className="mt-7 border-t border-slate-100 pt-5">{href ? <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-semibold text-blue-700 hover:text-blue-900">Visit project <ExternalLink className="ml-2 size-4" aria-hidden="true" /></a> : <span className="inline-flex items-center text-sm text-slate-500"><Icon className="mr-2 size-4" aria-hidden="true" />Archived project</span>}</div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-slate-50 py-16 sm:py-20"><div className="container mx-auto px-4"><div className="mx-auto max-w-3xl text-center"><h2 className="text-3xl font-semibold tracking-tight text-slate-950">Have a project of your own?</h2><p className="mt-4 text-lg leading-8 text-slate-600">We can help with a new website, a site that needs improvement, or the hosting and support that keeps an existing site moving.</p><Button asChild size="lg" className="mt-7 bg-blue-700 text-white hover:bg-blue-800"><Link href="/contact">Tell us about it <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button></div></div></section>
    </div>
  )
}
