"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { ArrowDownToLine, ArrowUpRight, BriefcaseBusiness, FileText, LogOut, Waves } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"

export type PortalProfile = { id: string; display_name: string; company_name: string; email: string | null }
export type PortalProject = { id: string; name: string; description: string; status: string; due_date: string | null }
export type PortalInvoice = { id: string; invoice_number: string; description: string; amount_cents: number; status: string; due_date: string | null }

const projectLabels: Record<string, string> = { planning: "Planning", in_progress: "In progress", review: "In review", complete: "Complete", on_hold: "On hold" }
const invoiceLabels: Record<string, string> = { draft: "Draft", sent: "Awaiting payment", paid: "Paid", overdue: "Overdue", cancelled: "Cancelled" }
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not scheduled"

export function CustomerDashboard({ profile, projects, invoices }: { profile: PortalProfile; projects: PortalProject[]; invoices: PortalInvoice[] }) {
  const router = useRouter()
  const [name, setName] = useState(profile.display_name)
  const [company, setCompany] = useState(profile.company_name)
  const [notice, setNotice] = useState("")
  const [saving, setSaving] = useState(false)

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setNotice("")
    const supabase = createClient()
    const { error } = await supabase.from("profiles").update({ display_name: name.trim(), company_name: company.trim(), updated_at: new Date().toISOString() }).eq("id", profile.id)
    setNotice(error ? "Couldn’t save your details. Please try again." : "Your details have been saved.")
    setSaving(false)
  }

  async function signOut() {
    await createClient().auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  const firstName = profile.display_name.trim().split(/\s+/)[0] || "there"
  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <a href="/portal" className="flex items-center gap-3 font-semibold"><span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Waves aria-hidden="true" className="size-5" /></span><span>Tsunami <span className="font-normal text-muted-foreground">Client space</span></span></a>
          <div className="flex items-center gap-3"><span className="hidden text-sm text-muted-foreground sm:inline">{profile.email}</span><Button variant="outline" size="sm" onClick={signOut}><LogOut aria-hidden="true" data-icon="inline-start" />Sign out</Button></div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div><p className="mb-2 text-sm font-semibold text-primary">CLIENT OVERVIEW</p><h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Good to see you, {firstName}.</h1><p className="mt-3 text-muted-foreground">Here’s the latest on your work with Tsunami Development.</p></div>
          <Button asChild variant="outline"><a href="/contact">Contact your team<ArrowUpRight aria-hidden="true" data-icon="inline-end" /></a></Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <SummaryCard icon={<BriefcaseBusiness aria-hidden="true" className="size-5" />} label="Active projects" value={String(projects.filter((item) => !["complete", "on_hold"].includes(item.status)).length)} />
          <SummaryCard icon={<FileText aria-hidden="true" className="size-5" />} label="Open invoices" value={String(invoices.filter((item) => ["sent", "overdue"].includes(item.status)).length)} />
          <SummaryCard icon={<ArrowDownToLine aria-hidden="true" className="size-5" />} label="Outstanding balance" value={currency.format(invoices.filter((item) => ["sent", "overdue"].includes(item.status)).reduce((sum, item) => sum + item.amount_cents, 0) / 100)} />
        </div>
        <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
          <Card>
            <CardHeader><CardTitle>Your projects</CardTitle><CardDescription>Project status and upcoming milestones.</CardDescription></CardHeader>
            <CardContent className="flex flex-col gap-3">
              {projects.length ? projects.map((project) => <article key={project.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-semibold">{project.name}</h3><p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">{project.description || "Your team is keeping this project moving."}</p><p className="mt-2 text-xs text-muted-foreground">Target date: {date(project.due_date)}</p></div><Badge variant={project.status === "complete" ? "secondary" : "outline"}>{projectLabels[project.status] ?? project.status}</Badge></article>) : <EmptyState title="No projects yet" body="When your first project is set up, you’ll see updates here." />}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Account details</CardTitle><CardDescription>Update the details your team uses to reach you.</CardDescription></CardHeader>
            <CardContent>
              <form onSubmit={saveProfile} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2"><Label htmlFor="client-name">Name</Label><Input id="client-name" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} /></div>
                <div className="flex flex-col gap-2"><Label htmlFor="client-company">Company</Label><Input id="client-company" maxLength={160} value={company} onChange={(event) => setCompany(event.target.value)} /></div>
                <div className="flex flex-col gap-2"><Label>Email</Label><Input readOnly value={profile.email ?? ""} aria-label="Email address, managed through sign-in" /></div>
                {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
                <Button type="submit" variant="outline" disabled={saving}>{saving ? "Saving…" : "Save account details"}</Button>
              </form>
            </CardContent>
          </Card>
        </div>
        <Card className="mt-6">
          <CardHeader><CardTitle>Invoices</CardTitle><CardDescription>Billing history and payment status.</CardDescription></CardHeader>
          <CardContent>
            {invoices.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs uppercase tracking-wide text-muted-foreground"><th className="pb-3 pr-4 font-medium">Invoice</th><th className="pb-3 pr-4 font-medium">Description</th><th className="pb-3 pr-4 font-medium">Due date</th><th className="pb-3 pr-4 font-medium">Amount</th><th className="pb-3 font-medium">Status</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id} className="border-b last:border-0"><td className="py-4 pr-4 font-medium">{invoice.invoice_number}</td><td className="py-4 pr-4 text-muted-foreground">{invoice.description || "Professional services"}</td><td className="py-4 pr-4 text-muted-foreground">{date(invoice.due_date)}</td><td className="py-4 pr-4 font-medium">{currency.format(invoice.amount_cents / 100)}</td><td className="py-4"><Badge variant={invoice.status === "paid" ? "secondary" : "outline"}>{invoiceLabels[invoice.status] ?? invoice.status}</Badge></td></tr>)}</tbody></table></div> : <EmptyState title="No invoices yet" body="Invoices from your Tsunami team will appear here." />}
          </CardContent>
        </Card>
        <p className="mt-8 text-center text-xs text-muted-foreground">Need a hand? <a href="/contact" className="font-medium text-primary underline-offset-4 hover:underline">Contact Tsunami Development</a></p>
      </div>
    </main>
  )
}

function SummaryCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <Card><CardContent className="flex items-center gap-4 p-5"><span className="inline-flex size-10 items-center justify-center rounded-lg bg-muted text-primary">{icon}</span><div className="min-w-0"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 truncate text-xl font-semibold">{value}</p></div></CardContent></Card>
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return <div className="rounded-lg border border-dashed px-5 py-8 text-center"><p className="font-medium">{title}</p><p className="mt-1 text-sm text-muted-foreground">{body}</p></div>
}
