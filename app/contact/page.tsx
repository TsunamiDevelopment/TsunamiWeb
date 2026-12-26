"use client"

import { useState } from "react"
import Script from "next/script"
import { ArrowRight, Check, Mail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

const serviceOptions = ["New website", "Website redesign", "Hosting", "Maintenance or support", "Something else"]

const initialForm = { firstName: "", lastName: "", email: "", company: "", projectType: [] as string[], message: "" }
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

export default function ContactPage() {
  const [form, setForm] = useState(initialForm)
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<"idle" | "success" | "error">("idle")

  function updateField(field: keyof typeof initialForm, value: string | string[]) {
    setForm((current) => ({ ...current, [field]: value }))
    setResult("idle")
  }

  function toggleService(service: string) {
    updateField(
      "projectType",
      form.projectType.includes(service)
        ? form.projectType.filter((selected) => selected !== service)
        : [...form.projectType, service],
    )
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setResult("idle")
    try {
      const turnstileToken = (document.querySelector("input[name='cf-turnstile-response']") as HTMLInputElement | null)?.value ?? ""
      const response = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, website: "", turnstileToken }) })
      const data = await response.json().catch(() => null) as { success?: boolean } | null
      if (!response.ok || data?.success !== true) throw new Error("Unable to send inquiry")
      setForm(initialForm)
      setResult("success")
    } catch {
      setResult("error")
    } finally {
      const turnstile = (window as Window & { turnstile?: { reset: () => void } }).turnstile
      turnstile?.reset()
      setPending(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <section className="bg-slate-950 py-20 text-white sm:py-24">
        <div className="container mx-auto px-4">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sky-300">Start a conversation</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">Tell us what you want your website to do.</h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-300">You do not need a finished brief or a technical plan. A few details about your idea, business, or current website are enough to get started.</p>
          </div>
        </div>
      </section>

      <section className="container mx-auto grid gap-10 px-4 py-12 sm:py-16 lg:grid-cols-[1.1fr_0.9fr]">
        {result === "success" ? (
          <section role="status" aria-live="polite" className="motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-4 motion-safe:duration-500 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white via-white to-emerald-50/70 p-6 shadow-sm sm:p-10">
            <div className="flex size-16 items-center justify-center rounded-full border-8 border-emerald-100 bg-emerald-50 text-emerald-700 shadow-sm">
              <Check className="size-7" strokeWidth={2.5} aria-hidden="true" />
            </div>
            <p className="mt-8 text-sm font-semibold uppercase tracking-[0.18em] text-emerald-700">Inquiry submitted</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Your inquiry has been received!</h2>
            <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">Thank you for reaching out to Tsunami Development. We've received your project details and will be in touch soon.</p>
            <div className="mt-8 flex flex-col gap-3 border-t border-emerald-100 pt-6 sm:flex-row">
              <a href="/" className="inline-flex h-11 items-center justify-center rounded-md bg-blue-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2">Return to website<ArrowRight className="ml-2 size-4" aria-hidden="true" /></a>
              <Button type="button" variant="outline" onClick={() => { setForm(initialForm); setResult("idle") }} className="h-11 border-slate-300 text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800">Submit another inquiry</Button>
            </div>
          </section>
        ) : (
          <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden"><label htmlFor="website">Website</label><input id="website" name="website" tabIndex={-1} autoComplete="off" /></div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div><Label htmlFor="firstName">First name</Label><Input id="firstName" className="mt-2" required value={form.firstName} onChange={(event) => updateField("firstName", event.target.value)} /></div>
              <div><Label htmlFor="lastName">Last name</Label><Input id="lastName" className="mt-2" required value={form.lastName} onChange={(event) => updateField("lastName", event.target.value)} /></div>
            </div>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div><Label htmlFor="email">Email address</Label><Input id="email" className="mt-2" type="email" required maxLength={254} value={form.email} onChange={(event) => updateField("email", event.target.value)} /></div>
              <div><Label htmlFor="company">Business or project name <span className="font-normal text-slate-400">(optional)</span></Label><Input id="company" className="mt-2" value={form.company} onChange={(event) => updateField("company", event.target.value)} /></div>
            </div>
            <fieldset className="mt-5">
              <legend className="text-sm font-medium leading-none">What services do you need?</legend>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {serviceOptions.map((service) => (
                  <label key={service} className="flex cursor-pointer items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50">
                    <input
                      type="checkbox"
                      name="projectType"
                      value={service}
                      checked={form.projectType.includes(service)}
                      onChange={() => toggleService(service)}
                      className="size-4 rounded border-slate-300 text-blue-700 accent-blue-700"
                    />
                    {service}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-5"><Label htmlFor="message">Tell us about it</Label><Textarea id="message" className="mt-2 min-h-36" required minLength={10} maxLength={4000} value={form.message} onChange={(event) => updateField("message", event.target.value)} placeholder="What are you hoping to build, improve, or solve?" /><p className="mt-1 text-xs text-slate-500">10–4,000 characters</p></div>
            {turnstileSiteKey && <><Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer /><div className="cf-turnstile mt-5" data-sitekey={turnstileSiteKey} data-theme="light" /></>}
            {result === "error" && <p role="alert" className="mt-5 text-sm font-medium text-red-700">We could not send the inquiry right now. Please make sure you have completed the CAPTCHA and try again. If the problem continues, email contact@tsunamidev.org instead.</p>}
            <Button type="submit" size="lg" disabled={pending} className="mt-6 bg-blue-700 text-white hover:bg-blue-800">{pending ? "Sending…" : "Send inquiry"}<ArrowRight className="ml-2 size-4" aria-hidden="true" /></Button>
            <p className="mt-3 text-xs leading-5 text-slate-500">There is no commitment in sending an inquiry. We will use your information only to respond to your project question.</p>
          </form>
        )}

        <aside className="lg:pl-6">
          <div className="rounded-2xl border border-blue-100 bg-blue-50 p-6 sm:p-8">
            <Mail className="size-7 text-blue-700" aria-hidden="true" />
            <h2 className="mt-5 text-2xl font-semibold text-slate-950">Prefer email?</h2>
            <p className="mt-3 leading-7 text-slate-600">You can also reach us directly. Include whatever context is useful, and we will reply with the next practical step.</p>
            <a href="mailto:contact@tsunamidev.org" className="mt-5 inline-block font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-900">contact@tsunamidev.org</a>
          </div>
          <div className="mt-8 border-t border-slate-200 pt-8">
            <h2 className="text-lg font-semibold text-slate-950">Already working with us?</h2>
            <p className="mt-2 leading-7 text-slate-600">Use the client portal to see project updates, review invoices, and keep everything related to your project in one place.</p>
            <a href="/login" className="mt-4 inline-flex items-center font-semibold text-blue-700 hover:text-blue-900">Open the client portal <ArrowRight className="ml-2 size-4" aria-hidden="true" /></a>
          </div>
        </aside>
      </section>
    </div>
  )
}
