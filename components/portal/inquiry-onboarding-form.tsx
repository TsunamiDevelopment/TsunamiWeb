"use client"

import { useState } from "react"
import { ArrowRight, CheckCircle2, FileUp, Waves } from "lucide-react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

type Inquiry = { id: string; full_name: string; business_name: string; service: string; description: string; budget: string; status: string; project_id: string | null }

export function InquiryOnboardingForm({ inquiry }: { inquiry: Inquiry }) {
  const router = useRouter()
  const [name, setName] = useState(inquiry.business_name || `${inquiry.full_name}'s project`)
  const [description, setDescription] = useState(inquiry.description)
  const [goals, setGoals] = useState("")
  const [timeline, setTimeline] = useState("")
  const [files, setFiles] = useState<File[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError("")
    const details = [`Services requested: ${inquiry.service || "Not specified"}`, `Project goals: ${goals.trim() || "Not specified"}`, `Initial inquiry: ${description.trim()}`, `Preferred timeline: ${timeline || "Not specified"}`, inquiry.budget ? `Estimated budget: ${inquiry.budget}` : ""].filter(Boolean).join("\n\n").slice(0, 1000)
    try {
      const response = await fetch("/api/portal/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name.trim(), description: details, dueDate: timeline || null, inquiryId: inquiry.id }) })
      const result = await response.json().catch(() => null) as { project?: { id: string }; error?: string } | null
      if (!response.ok || !result?.project) throw new Error(result?.error ?? "Unable to create your project request.")
      const client = createClient()
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) continue
        const path = `${result.project.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`
        const upload = await client.storage.from("project-attachments").upload(path, file, { upsert: false })
        if (upload.error) continue
        await fetch(`/api/portal/projects/${result.project.id}/response`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: "Supporting file attached during project onboarding.", attachmentPath: path, attachmentName: file.name }) })
      }
      router.replace("/portal")
      router.refresh()
    } catch (submitError) { setError(submitError instanceof Error ? submitError.message : "Unable to create your project request.") } finally { setPending(false) }
  }

  return <main className="min-h-screen bg-slate-50"><header className="border-b bg-white"><div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4"><span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Waves className="size-5" aria-hidden="true" /></span><span className="font-semibold">Tsunami <span className="font-normal text-muted-foreground">Client portal</span></span></div></header><div className="mx-auto max-w-3xl px-4 py-10 sm:py-16"><div className="mb-8"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">One last step</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">Complete your project request</h1><p className="mt-4 max-w-2xl leading-7 text-slate-600">We saved the information from your first conversation. Review it, add any goals or timing that matter, and send the request to your Tsunami project workspace.</p></div><Card><CardHeader><CardTitle>{inquiry.business_name || "Your project"}</CardTitle><CardDescription>Requested service: {inquiry.service || "Not specified"}</CardDescription></CardHeader><CardContent><form onSubmit={submit} className="space-y-5"><div><Label htmlFor="onboarding-name">Project name</Label><Input id="onboarding-name" className="mt-2" required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></div><div><Label htmlFor="onboarding-description">Project description</Label><Textarea id="onboarding-description" className="mt-2 min-h-28" required maxLength={4000} value={description} onChange={(event) => setDescription(event.target.value)} /></div><div><Label htmlFor="onboarding-goals">Goals and requirements</Label><Textarea id="onboarding-goals" className="mt-2 min-h-28" maxLength={2000} value={goals} onChange={(event) => setGoals(event.target.value)} placeholder="What should the website help you or your customers do?" /></div><div><Label htmlFor="onboarding-timeline">Preferred timeline</Label><Input id="onboarding-timeline" className="mt-2" type="date" value={timeline} onChange={(event) => setTimeline(event.target.value)} /></div><div><Label htmlFor="onboarding-files">Supporting files <span className="font-normal text-muted-foreground">(optional, up to 10 MB each)</span></Label><div className="mt-2 rounded-lg border border-dashed p-4"><Input id="onboarding-files" type="file" multiple onChange={(event) => setFiles(Array.from(event.target.files ?? []).slice(0, 5))} /><p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><FileUp className="size-3.5" aria-hidden="true" />You can add up to five files.</p></div></div>{error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}<Button type="submit" size="lg" disabled={pending}>{pending ? "Submitting request…" : "Submit project request"}<ArrowRight className="ml-2 size-4" aria-hidden="true" /></Button><p className="flex items-center gap-2 text-xs text-slate-500"><CheckCircle2 className="size-3.5" aria-hidden="true" />Your request will appear in your client portal for future updates.</p></form></CardContent></Card></div></main>
}
