import {
  ArrowRight,
  Check,
  Code2,
  Gift,
  Globe2,
  LifeBuoy,
  Palette,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react"
import Link from "next/link"

import { Button } from "@/components/ui/button"
import { CHRISTMAS_SALE, isChristmasSaleActive } from "@/lib/christmas-sale"

export const revalidate = 300

const services = [
  { icon: Palette, title: "Website design", description: "A clear, polished design that fits your business and helps visitors understand what you offer.", detail: "Structure, visual direction, responsive layouts" },
  { icon: Code2, title: "Website development", description: "A carefully built site that works the way it should across phones, tablets, and desktops.", detail: "Responsive build, testing, integrations" },
  { icon: Server, title: "Hosting", description: "A dependable home for your website, with one team to contact when you need help.", detail: "Deployment, domain connection, ongoing hosting" },
  { icon: LifeBuoy, title: "Maintenance and support", description: "Keep your website useful after launch with updates, fixes, and practical help when something changes.", detail: "Updates, troubleshooting, continued improvements" },
]

const projects = [
  { name: "Wanner Lawn Care Services", type: "Business website", description: "A clean, professional website for a local landscaping and property maintenance business, showcasing its services and completed projects.", image: "/assets/img/wls.png", href: "https://wannerlawncareservices.com", status: "Verified Business" },
  { name: "MultiEgg", type: "Technical project", description: "A Pterodactyl project focused on bringing multiple game server configurations together in one place.", image: "/assets/img/multiegg.png", href: "https://multiegg.tsunamidev.org", status: "Project site" },
  { name: "CreateNow", type: "Archived project", description: "A game server management project built for small groups launching and managing Minecraft servers.", image: "/assets/img/createnow.png", href: null, status: "Archived" },
]

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <div className="border-b border-blue-100 bg-blue-50 px-4 py-3 text-center text-sm text-blue-950">
        <span className="font-semibold">The new Tsunami Development site is live.</span>{" "}
        Existing clients can manage projects, updates, invoices, and payments in the{" "}
        <Link href="/login" className="font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900">client portal</Link>.
      </div>

      <section className="relative overflow-hidden bg-slate-950 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_10%,rgba(14,165,233,0.22),transparent_34%),radial-gradient(circle_at_10%_90%,rgba(37,99,235,0.18),transparent_32%)]" />
        <div className="container relative mx-auto px-4 py-16 sm:px-6 sm:py-24 lg:py-32">
          <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
            <div className="max-w-3xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-sky-200"><Sparkles className="size-4" aria-hidden="true" />Web design, development, and hosting</div>
              <Link href="#christmas-sale" className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1.5 text-sm font-medium text-emerald-200 transition-colors hover:border-emerald-200/50 hover:bg-emerald-300/15 hover:text-white"><Gift className="size-4" aria-hidden="true" />Christmas Sale: give your business a fresh start</Link>
              <h1 className="max-w-3xl text-[2.35rem] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-5xl lg:text-6xl">Your website should move your business forward—not become another job.</h1>
              <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300 sm:text-xl">Tsunami Development designs, builds, hosts, and supports websites for small businesses, entrepreneurs, creators, and people with an idea to bring online.</p>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-400">You have enough to focus on. Let us take care of your website, from the initial details to launch, so you can spend more time doing what you do best.</p>
              <p className="mt-4 max-w-2xl text-sm leading-6 text-emerald-200/90">Ask about special pricing for eligible new website projects. <Link href="#christmas-sale" className="font-semibold text-emerald-100 underline decoration-emerald-300/60 underline-offset-4 hover:text-white">Learn about the Christmas Special</Link>.</p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="bg-sky-400 text-slate-950 hover:bg-sky-300"><Link href="/contact">Tell Us About Your Project <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button>
                <Button asChild size="lg" variant="outline" className="border-white/25 bg-white/5 text-white hover:bg-white hover:text-slate-950"><Link href="#work">See our work</Link></Button>
              </div>
              <p className="mt-4 text-sm text-slate-400">No account needed. Just tell us what you have in mind.</p>
            </div>
            <div className="w-full lg:justify-self-end">
              <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-5 shadow-2xl shadow-sky-950/30 backdrop-blur sm:p-8">
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">What you get</p>
                <ul className="mt-6 space-y-5">
                  {["A website designed for your goals", "A guided process from the first idea through launch.", "A dedicated point of contact when you have questions or need help.", "Reliable hosting and continued support after launch."].map((item) => <li key={item} className="flex gap-3 text-slate-200"><span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-sky-400 text-slate-950"><Check className="size-3.5" strokeWidth={3} aria-hidden="true" /></span><span className="leading-6">{item}</span></li>)}
                </ul>
                <div className="mt-8 border-t border-white/10 pt-5 text-sm leading-6 text-slate-400">A good website is more than code. It is a clear, dependable part of how people find and trust your business.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {isChristmasSaleActive() && <section id="christmas-sale" className="scroll-mt-24 border-b border-emerald-200/20 bg-slate-900 py-12 text-white sm:py-14">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-16">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-emerald-300"><Gift className="size-4" aria-hidden="true" /> Christmas Special</p>
              <h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">Give your business a fresh start.</h2>
              <p className="mt-4 max-w-xl text-lg leading-8 text-slate-300">Special pricing is available for eligible new website projects when you inquire by <span className="font-semibold text-white">{CHRISTMAS_SALE.endDateLabel}</span>. Tell us what you want to build, and we will confirm the offer that fits your project before any work begins.</p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-6 sm:p-8">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-emerald-300">Static website projects</p><p className="mt-2 text-3xl font-semibold text-white">{CHRISTMAS_SALE.staticWebsiteDiscountPercent}% <span className="text-lg text-emerald-200">OFF</span></p><p className="mt-2 text-sm leading-6 text-slate-300">Eligible design and development costs.</p></div>
                <div className="rounded-xl border border-sky-300/20 bg-sky-300/10 p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">Custom website projects</p><p className="mt-2 text-3xl font-semibold text-white">{CHRISTMAS_SALE.customWebsiteDiscountPercent}% <span className="text-lg text-sky-200">OFF</span></p><p className="mt-2 text-sm leading-6 text-slate-300">Eligible design and development costs.</p></div>
              </div>
              <div className="mt-5 rounded-xl border border-white/10 bg-slate-950/30 p-4 text-sm leading-6 text-slate-300"><p className="font-semibold text-white">Regular pricing applies to:</p><p className="mt-1">Website hosting, maintenance and support, custom integrations, and additional services unless otherwise specified.</p></div>
              <div className="mt-5 border-t border-white/10 pt-5 text-sm leading-6 text-slate-400">To claim the offer, submit your project inquiry before <span className="font-semibold text-slate-200">{CHRISTMAS_SALE.endDateLabel}</span> and mention the Christmas Special. Discounts apply only to eligible website design and development costs. Final eligibility and terms will be confirmed with your project details.</div>
              <Button asChild size="lg" className="mt-6 w-full bg-sky-400 text-slate-950 hover:bg-sky-300 sm:w-auto"><Link href="/contact">Start Your Project <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button>
            </div>
          </div>
        </div>
      </section>}

      <section className="border-b border-slate-200 bg-white py-14 sm:py-16">
        <div className="container mx-auto px-4 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-end"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">Why work with us</p><h2 className="mt-3 max-w-xl text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Keep your attention on the business. We will keep an eye on the website.</h2></div><p className="max-w-2xl text-lg leading-8 text-slate-600">Building a site is only one part of the job. The valuable part is having someone think through the details, test the experience, solve the problems, and stay available after launch.</p></div>
          <div className="mt-12 grid gap-8 border-t border-slate-200 pt-8 lg:grid-cols-3">
            {[{ icon: ShieldCheck, title: "Thoughtful, not cookie-cutter", text: "Your site should fit your goals and audience, not force your business into a template." }, { icon: Code2, title: "Built and tested with care", text: "We pay attention to the details that make a site easier to use, maintain, and trust." }, { icon: LifeBuoy, title: "Help after launch", text: "When a question or problem comes up, you have a real point of contact." }].map(({ icon: Icon, title, text }) => <div key={title}><Icon className="size-6 text-blue-600" aria-hidden="true" /><h3 className="mt-4 text-lg font-semibold text-slate-950">{title}</h3><p className="mt-2 leading-7 text-slate-600">{text}</p></div>)}
          </div>
        </div>
      </section>

      <section id="services" className="bg-slate-50 py-16 sm:py-24">
        <div className="container mx-auto px-4 sm:px-6"><div className="max-w-2xl"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">What we do</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Everything your website needs, without the handoff maze.</h2><p className="mt-5 text-lg leading-8 text-slate-600">Start with the part you need now. Add ongoing hosting or support when it makes sense for you.</p></div>
          <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 lg:grid-cols-2">{services.map(({ icon: Icon, title, description, detail }) => <article key={title} className="bg-white p-7 transition-colors hover:bg-blue-50/30 sm:p-8"><Icon className="size-7 text-blue-600" aria-hidden="true" /><h3 className="mt-6 text-xl font-semibold text-slate-950">{title}</h3><p className="mt-3 leading-7 text-slate-600">{description}</p><p className="mt-5 border-t border-slate-100 pt-4 text-sm font-medium text-slate-500">{detail}</p></article>)}</div>
          <div className="mt-8 flex flex-col justify-between gap-5 rounded-2xl border border-blue-100 bg-blue-50 p-6 sm:flex-row sm:items-center sm:p-8"><div><p className="font-semibold text-slate-950">Not sure what you need yet?</p><p className="mt-1 text-slate-600">Tell us what you are trying to accomplish and we can talk through the right starting point.</p></div><Button asChild variant="outline" className="shrink-0 border-blue-200 bg-white text-blue-700 hover:bg-blue-100"><Link href="/contact">Talk through your idea <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button></div>
        </div>
      </section>

      <section className="bg-white py-20 sm:py-24"><div className="container mx-auto px-4"><div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]"><div><p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-600">A clear process</p><h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">From first conversation to a website you can rely on.</h2><p className="mt-5 leading-7 text-slate-600">You do not need to arrive with a perfect plan. We can start with what you know, what you want to improve, and where you want to go.</p></div><ol className="divide-y divide-slate-200 border-y border-slate-200">{[["01", "Tell us about the project", "Share the idea, the problem, or the website that needs work. We will ask the useful questions and help define the next step."], ["02", "We design and build", "We turn the plan into a focused website, test the experience, and keep you informed as the work takes shape."], ["03", "Launch and keep moving", "Once the site is ready, we help get it live and can stay involved with hosting, maintenance, and support."]].map(([number, title, description]) => <li key={number} className="grid gap-4 py-7 sm:grid-cols-[3rem_1fr] sm:gap-6"><span className="text-sm font-semibold text-blue-600">{number}</span><div><h3 className="text-xl font-semibold text-slate-950">{title}</h3><p className="mt-2 leading-7 text-slate-600">{description}</p></div></li>)}</ol></div></div></section>

      <section id="work" className="bg-slate-950 py-20 text-white sm:py-24"><div className="container mx-auto px-4"><div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end"><div className="max-w-2xl"><p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">Selected work and projects</p><h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">A few things we have built and supported.</h2><p className="mt-5 text-lg leading-8 text-slate-300">From business websites to unique technical projects, take a look at what we've been working on.</p></div><Button asChild variant="outline" className="w-fit border-white/20 bg-white/5 text-white hover:bg-white hover:text-slate-950"><Link href="/projects">View all work <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button></div><div className="mt-12 grid gap-5 lg:grid-cols-3">{projects.map((project) => <article key={project.name} className="flex flex-col rounded-2xl border border-white/10 bg-white/[0.06] p-6"><div className="flex items-center justify-between gap-4"><div className="flex size-14 items-center justify-center rounded-xl bg-white p-2"><img src={project.image} alt="" className="max-h-full max-w-full object-contain" /></div><span className="text-right text-xs font-medium uppercase tracking-wider text-sky-300">{project.status}</span></div><p className="mt-7 text-sm text-slate-400">{project.type}</p><h3 className="mt-2 text-xl font-semibold">{project.name}</h3><p className="mt-3 flex-1 leading-7 text-slate-300">{project.description}</p>{project.href ? <a href={project.href} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center font-semibold text-sky-300 hover:text-white">Visit project <ArrowRight className="ml-2 size-4" aria-hidden="true" /></a> : <span className="mt-6 text-sm text-slate-500">No longer active</span>}</article>)}</div></div></section>

      <section className="bg-blue-50 py-20 sm:py-24"><div className="container mx-auto px-4"><div className="mx-auto max-w-3xl text-center"><Globe2 className="mx-auto size-8 text-blue-600" aria-hidden="true" /><h2 className="mt-5 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Have a website idea, an outdated site, or a problem to solve?</h2><p className="mt-5 text-lg leading-8 text-slate-600">Start with a conversation. We will learn what you need, explain what we can help with, and figure out whether we are a good fit.</p><div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><Button asChild size="lg" className="bg-blue-700 text-white hover:bg-blue-800"><Link href="/contact">Tell us about your project <ArrowRight className="ml-2 size-4" aria-hidden="true" /></Link></Button><Button asChild size="lg" variant="outline" className="border-blue-200 bg-white text-slate-700 hover:bg-blue-100"><Link href="/login">Client portal</Link></Button></div></div></div></section>
    </div>
  )
}
