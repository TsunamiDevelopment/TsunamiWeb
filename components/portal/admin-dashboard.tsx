"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { BriefcaseBusiness, FileText, LayoutDashboard, LogOut, Users, Waves, Plus, Trash2, ShieldCheck } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { PortalInvoice, PortalProfile, PortalProject } from "@/components/portal/customer-dashboard"
import { AdminAccountManager } from "@/components/portal/admin-account-manager"
import type { AdminAccount, AdminAccountEvent } from "@/components/portal/admin-account-types"

type Customer = PortalProfile & { created_at: string }
type ManagedProject = PortalProject & { user_id: string }
type ManagedInvoice = PortalInvoice & { user_id: string }
type View = "overview" | "projects" | "invoices" | "customers" | "accounts"
const projectStates = ["planning", "in_progress", "review", "complete", "on_hold"]
const invoiceStates = ["draft", "sent", "paid", "overdue", "cancelled"]
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—"

export function AdminDashboard({ initialCustomers, initialProjects, initialInvoices, initialAccounts, initialAccountEvents, adminEmail, adminUserId }: { initialCustomers: Customer[]; initialProjects: ManagedProject[]; initialInvoices: ManagedInvoice[]; initialAccounts: AdminAccount[]; initialAccountEvents: AdminAccountEvent[]; adminEmail: string; adminUserId: string }) {
  const [customers, setCustomers] = useState(initialCustomers)
  const [projects, setProjects] = useState(initialProjects)
  const [invoices, setInvoices] = useState(initialInvoices)
  const [view, setView] = useState<View>("overview")
  const [message, setMessage] = useState("")
  const [pending, setPending] = useState(false)
  const [projectName, setProjectName] = useState("")
  const [projectDescription, setProjectDescription] = useState("")
  const [projectCustomer, setProjectCustomer] = useState("")
  const [projectDueDate, setProjectDueDate] = useState("")
  const [invoiceCustomer, setInvoiceCustomer] = useState("")
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [invoiceDescription, setInvoiceDescription] = useState("")
  const [invoiceAmount, setInvoiceAmount] = useState("")
  const [invoiceDueDate, setInvoiceDueDate] = useState("")
  const [editCustomerId, setEditCustomerId] = useState("")
  const [editName, setEditName] = useState("")
  const [editCompany, setEditCompany] = useState("")
  const router = useRouter()
  const supabase = createClient()

  async function signOut() {
    await supabase.auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!projectCustomer) { setMessage("Select a customer before adding the project."); return }
    setPending(true); setMessage("")
    const { data, error } = await supabase.from("projects").insert({ user_id: projectCustomer, name: projectName.trim(), description: projectDescription.trim(), due_date: projectDueDate || null }).select("id,user_id,name,description,status,due_date").single()
    if (error) setMessage("Couldn’t save the project. Check the fields and try again.")
    else { setProjects((current) => [data, ...current]); setProjectName(""); setProjectDescription(""); setProjectDueDate(""); setMessage("Project added.") }
    setPending(false)
  }

  async function createInvoice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const amount = Number(invoiceAmount)
    if (!invoiceCustomer || !Number.isFinite(amount) || amount < 0 || amount > 10000000) { setMessage("Choose a customer and enter a valid invoice amount."); return }
    setPending(true); setMessage("")
    const { data, error } = await supabase.from("invoices").insert({ user_id: invoiceCustomer, invoice_number: invoiceNumber.trim(), description: invoiceDescription.trim(), amount_cents: Math.round(amount * 100), due_date: invoiceDueDate || null }).select("id,user_id,invoice_number,description,amount_cents,status,due_date").single()
    if (error) setMessage("Couldn’t save the invoice. Check that the invoice number is unique and try again.")
    else { setInvoices((current) => [data, ...current]); setInvoiceNumber(""); setInvoiceDescription(""); setInvoiceAmount(""); setInvoiceDueDate(""); setMessage("Invoice added.") }
    setPending(false)
  }

  async function updateProjectStatus(id: string, status: string) {
    setMessage("")
    const { error } = await supabase.from("projects").update({ status, updated_at: new Date().toISOString() }).eq("id", id)
    if (error) setMessage("Couldn’t update the project status.")
    else setProjects((current) => current.map((item) => item.id === id ? { ...item, status } : item))
  }

  async function updateInvoiceStatus(id: string, status: string) {
    setMessage("")
    const { error } = await supabase.from("invoices").update({ status, updated_at: new Date().toISOString() }).eq("id", id)
    if (error) setMessage("Couldn’t update the invoice status.")
    else setInvoices((current) => current.map((item) => item.id === id ? { ...item, status } : item))
  }

  async function deleteRecord(table: "projects" | "invoices", id: string) {
    setMessage("")
    const { error } = await supabase.from(table).delete().eq("id", id)
    if (error) setMessage(`Couldn’t remove this ${table === "projects" ? "project" : "invoice"}.`)
    else if (table === "projects") setProjects((current) => current.filter((item) => item.id !== id))
    else setInvoices((current) => current.filter((item) => item.id !== id))
  }

  function selectCustomer(customer: Customer) {
    setEditCustomerId(customer.id)
    setEditName(customer.display_name)
    setEditCompany(customer.company_name)
  }

  async function updateCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editCustomerId) return
    setPending(true); setMessage("")
    const { error } = await supabase.from("profiles").update({ display_name: editName.trim(), company_name: editCompany.trim(), updated_at: new Date().toISOString() }).eq("id", editCustomerId)
    if (error) setMessage("Couldn’t update this customer profile.")
    else { setCustomers((current) => current.map((item) => item.id === editCustomerId ? { ...item, display_name: editName.trim(), company_name: editCompany.trim() } : item)); setMessage("Customer details saved.") }
    setPending(false)
  }

  const navigation: { id: View; label: string; icon: React.ReactNode }[] = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard aria-hidden="true" className="size-4" /> },
    { id: "projects", label: "Projects", icon: <BriefcaseBusiness aria-hidden="true" className="size-4" /> },
    { id: "invoices", label: "Invoices", icon: <FileText aria-hidden="true" className="size-4" /> },
    { id: "customers", label: "Customers", icon: <Users aria-hidden="true" className="size-4" /> },
    { id: "accounts", label: "Accounts", icon: <ShieldCheck aria-hidden="true" className="size-4" /> },
  ]

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <a href="/admin" className="flex items-center gap-3 font-semibold"><span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Waves aria-hidden="true" className="size-5" /></span><span>Tsunami <span className="font-normal text-muted-foreground">Operations</span></span></a>
          <div className="flex items-center gap-3"><span className="hidden text-sm text-muted-foreground sm:inline">{adminEmail}</span><Button variant="outline" size="sm" onClick={signOut}><LogOut aria-hidden="true" data-icon="inline-start" />Sign out</Button></div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8 lg:py-10">
        <aside><p className="mb-3 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Workspace</p><nav aria-label="Admin sections" className="flex gap-2 overflow-x-auto lg:flex-col">{navigation.map((item) => <button key={item.id} type="button" onClick={() => { setView(item.id); setMessage("") }} aria-current={view === item.id ? "page" : undefined} className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${view === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-background hover:text-foreground"}`}>{item.icon}{item.label}</button>)}</nav><div className="mt-8 hidden rounded-lg border bg-background p-4 text-sm leading-relaxed text-muted-foreground lg:block"><p className="font-semibold text-foreground">Private workspace</p><p className="mt-2">Customer data and billing records are protected by Supabase row-level security.</p></div></aside>
        <section className="min-w-0">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">Tsunami operations</p><h1 className="text-3xl font-semibold tracking-tight">{navigation.find((item) => item.id === view)?.label}</h1><p className="mt-2 text-sm text-muted-foreground">Manage projects, billing, and customer accounts.</p></div><p className="text-sm text-muted-foreground">{new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</p></div>
          {message && <p role="status" className="mb-5 rounded-lg border bg-background px-4 py-3 text-sm">{message}</p>}
          {view === "overview" && <Overview customers={customers} projects={projects} invoices={invoices} setView={setView} />}
          {view === "projects" && <ProjectsView customers={customers} projects={projects} createProject={createProject} projectName={projectName} setProjectName={setProjectName} projectDescription={projectDescription} setProjectDescription={setProjectDescription} projectCustomer={projectCustomer} setProjectCustomer={setProjectCustomer} projectDueDate={projectDueDate} setProjectDueDate={setProjectDueDate} updateStatus={updateProjectStatus} remove={(id) => deleteRecord("projects", id)} pending={pending} />}
          {view === "invoices" && <InvoicesView customers={customers} invoices={invoices} createInvoice={createInvoice} invoiceCustomer={invoiceCustomer} setInvoiceCustomer={setInvoiceCustomer} invoiceNumber={invoiceNumber} setInvoiceNumber={setInvoiceNumber} invoiceDescription={invoiceDescription} setInvoiceDescription={setInvoiceDescription} invoiceAmount={invoiceAmount} setInvoiceAmount={setInvoiceAmount} invoiceDueDate={invoiceDueDate} setInvoiceDueDate={setInvoiceDueDate} updateStatus={updateInvoiceStatus} remove={(id) => deleteRecord("invoices", id)} pending={pending} />}
          {view === "customers" && <CustomersView customers={customers} selectedId={editCustomerId} editName={editName} setEditName={setEditName} editCompany={editCompany} setEditCompany={setEditCompany} selectCustomer={selectCustomer} updateCustomer={updateCustomer} pending={pending} />}
          {view === "accounts" && <AdminAccountManager initialData={{ accounts: initialAccounts, events: initialAccountEvents }} adminUserId={adminUserId} />}
        </section>
      </div>
    </main>
  )
}

function Overview({ customers, projects, invoices, setView }: { customers: Customer[]; projects: ManagedProject[]; invoices: ManagedInvoice[]; setView: (view: View) => void }) {
  const activeProjects = projects.filter((item) => !["complete", "on_hold"].includes(item.status)).length
  const unpaid = invoices.filter((item) => ["sent", "overdue"].includes(item.status))
  const total = unpaid.reduce((sum, item) => sum + item.amount_cents, 0)
  return <>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric title="Customers" value={customers.length.toString()} detail="Registered client accounts" icon={<Users aria-hidden="true" />} /><Metric title="Active projects" value={activeProjects.toString()} detail="Across all customers" icon={<BriefcaseBusiness aria-hidden="true" />} /><Metric title="Unpaid invoices" value={unpaid.length.toString()} detail="Awaiting settlement" icon={<FileText aria-hidden="true" />} /><Metric title="Outstanding" value={currency.format(total / 100)} detail="Open invoice total" icon={<FileText aria-hidden="true" />} /></div>
    <div className="mt-6 grid gap-6 xl:grid-cols-2"><Card><CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Recent projects</CardTitle><CardDescription className="mt-1">Latest customer work.</CardDescription></div><Button variant="outline" size="sm" onClick={() => setView("projects")}>Manage</Button></CardHeader><CardContent className="flex flex-col gap-3">{projects.slice(0, 5).map((project) => <div key={project.id} className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"><div className="min-w-0"><p className="truncate font-medium">{project.name}</p><p className="text-sm text-muted-foreground">{customerName(customers, project.user_id)}</p></div><Badge variant="outline">{project.status.replaceAll("_", " ")}</Badge></div>)}{projects.length === 0 && <Empty text="Projects you create will appear here." />}</CardContent></Card><Card><CardHeader className="flex flex-row items-center justify-between"><div><CardTitle>Recent invoices</CardTitle><CardDescription className="mt-1">Billing across customers.</CardDescription></div><Button variant="outline" size="sm" onClick={() => setView("invoices")}>Manage</Button></CardHeader><CardContent className="flex flex-col gap-3">{invoices.slice(0, 5).map((invoice) => <div key={invoice.id} className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"><div className="min-w-0"><p className="truncate font-medium">{invoice.invoice_number} <span className="font-normal text-muted-foreground">· {customerName(customers, invoice.user_id)}</span></p><p className="text-sm text-muted-foreground">{currency.format(invoice.amount_cents / 100)}</p></div><Badge variant="outline">{invoice.status}</Badge></div>)}{invoices.length === 0 && <Empty text="Invoices you create will appear here." />}</CardContent></Card></div>
  </>
}

function Metric({ title, value, detail, icon }: { title: string; value: string; detail: string; icon: React.ReactNode }) {
  return <Card><CardContent className="p-5"><div className="flex items-center justify-between text-muted-foreground"><span className="text-sm">{title}</span><span className="text-primary">{icon}</span></div><p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-xs text-muted-foreground">{detail}</p></CardContent></Card>
}

function ProjectsView({ customers, projects, createProject, projectName, setProjectName, projectDescription, setProjectDescription, projectCustomer, setProjectCustomer, projectDueDate, setProjectDueDate, updateStatus, remove, pending }: { customers: Customer[]; projects: ManagedProject[]; createProject: (event: React.FormEvent<HTMLFormElement>) => Promise<void>; projectName: string; setProjectName: (value: string) => void; projectDescription: string; setProjectDescription: (value: string) => void; projectCustomer: string; setProjectCustomer: (value: string) => void; projectDueDate: string; setProjectDueDate: (value: string) => void; updateStatus: (id: string, status: string) => void; remove: (id: string) => void; pending: boolean }) {
  return <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"><Card><CardHeader><CardTitle>Project list</CardTitle><CardDescription>Change status or remove a project.</CardDescription></CardHeader><CardContent className="flex flex-col gap-3">{projects.map((project) => <div key={project.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold">{project.name}</p><p className="mt-1 text-sm text-muted-foreground">{customerName(customers, project.user_id)} · Due {date(project.due_date)}</p>{project.description && <p className="mt-2 text-sm text-muted-foreground">{project.description}</p>}</div><div className="flex items-center gap-2"><select aria-label={`Status for ${project.name}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={project.status} onChange={(event) => updateStatus(project.id, event.target.value)}>{projectStates.map((state) => <option key={state} value={state}>{state.replaceAll("_", " ")}</option>)}</select><Button aria-label={`Delete ${project.name}`} variant="outline" size="icon" onClick={() => remove(project.id)}><Trash2 aria-hidden="true" className="size-4" /></Button></div></div>)}{projects.length === 0 && <Empty text="No projects yet. Add one for a customer." />}</CardContent></Card><Card><CardHeader><CardTitle>New project</CardTitle><CardDescription>Assign the project to a registered customer.</CardDescription></CardHeader><CardContent><form onSubmit={createProject} className="flex flex-col gap-4"><div className="flex flex-col gap-2"><Label htmlFor="project-title">Project name</Label><Input id="project-title" maxLength={160} required value={projectName} onChange={(event) => setProjectName(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="project-owner">Customer</Label><CustomerSelect id="project-owner" customers={customers} value={projectCustomer} onChange={setProjectCustomer} /></div><div className="flex flex-col gap-2"><Label htmlFor="project-description">Description</Label><Input id="project-description" maxLength={1000} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="project-date">Target date</Label><Input id="project-date" type="date" value={projectDueDate} onChange={(event) => setProjectDueDate(event.target.value)} /></div><Button type="submit" disabled={pending || customers.length === 0}><Plus aria-hidden="true" data-icon="inline-start" />Add project</Button></form></CardContent></Card></div>
}

function InvoicesView({ customers, invoices, createInvoice, invoiceCustomer, setInvoiceCustomer, invoiceNumber, setInvoiceNumber, invoiceDescription, setInvoiceDescription, invoiceAmount, setInvoiceAmount, invoiceDueDate, setInvoiceDueDate, updateStatus, remove, pending }: { customers: Customer[]; invoices: ManagedInvoice[]; createInvoice: (event: React.FormEvent<HTMLFormElement>) => Promise<void>; invoiceCustomer: string; setInvoiceCustomer: (value: string) => void; invoiceNumber: string; setInvoiceNumber: (value: string) => void; invoiceDescription: string; setInvoiceDescription: (value: string) => void; invoiceAmount: string; setInvoiceAmount: (value: string) => void; invoiceDueDate: string; setInvoiceDueDate: (value: string) => void; updateStatus: (id: string, status: string) => void; remove: (id: string) => void; pending: boolean }) {
  return <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"><Card><CardHeader><CardTitle>Invoice register</CardTitle><CardDescription>Track invoice state and amounts.</CardDescription></CardHeader><CardContent className="flex flex-col gap-3">{invoices.map((invoice) => <div key={invoice.id} className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-semibold">{invoice.invoice_number} <span className="font-normal text-muted-foreground">· {customerName(customers, invoice.user_id)}</span></p><p className="mt-1 text-sm text-muted-foreground">{invoice.description || "Professional services"} · {currency.format(invoice.amount_cents / 100)} · Due {date(invoice.due_date)}</p></div><div className="flex items-center gap-2"><select aria-label={`Status for invoice ${invoice.invoice_number}`} className="h-9 rounded-md border bg-background px-2 text-sm" value={invoice.status} onChange={(event) => updateStatus(invoice.id, event.target.value)}>{invoiceStates.map((state) => <option key={state} value={state}>{state}</option>)}</select><Button aria-label={`Delete invoice ${invoice.invoice_number}`} variant="outline" size="icon" onClick={() => remove(invoice.id)}><Trash2 aria-hidden="true" className="size-4" /></Button></div></div>)}{invoices.length === 0 && <Empty text="No invoices yet. Add one for a customer." />}</CardContent></Card><Card><CardHeader><CardTitle>New invoice</CardTitle><CardDescription>Use a unique invoice number.</CardDescription></CardHeader><CardContent><form onSubmit={createInvoice} className="flex flex-col gap-4"><div className="flex flex-col gap-2"><Label htmlFor="invoice-owner">Customer</Label><CustomerSelect id="invoice-owner" customers={customers} value={invoiceCustomer} onChange={setInvoiceCustomer} /></div><div className="flex flex-col gap-2"><Label htmlFor="invoice-number">Invoice number</Label><Input id="invoice-number" maxLength={40} required value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="invoice-description">Description</Label><Input id="invoice-description" maxLength={1000} value={invoiceDescription} onChange={(event) => setInvoiceDescription(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="invoice-amount">Amount (USD)</Label><Input id="invoice-amount" type="number" min="0" max="10000000" step="0.01" required value={invoiceAmount} onChange={(event) => setInvoiceAmount(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="invoice-date">Due date</Label><Input id="invoice-date" type="date" value={invoiceDueDate} onChange={(event) => setInvoiceDueDate(event.target.value)} /></div><Button type="submit" disabled={pending || customers.length === 0}><Plus aria-hidden="true" data-icon="inline-start" />Add invoice</Button></form></CardContent></Card></div>
}

function CustomersView({ customers, selectedId, editName, setEditName, editCompany, setEditCompany, selectCustomer, updateCustomer, pending }: { customers: Customer[]; selectedId: string; editName: string; setEditName: (value: string) => void; editCompany: string; setEditCompany: (value: string) => void; selectCustomer: (customer: Customer) => void; updateCustomer: (event: React.FormEvent<HTMLFormElement>) => void; pending: boolean }) {
  return <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]"><Card><CardHeader><CardTitle>Customer accounts</CardTitle><CardDescription>Registered accounts and contact details.</CardDescription></CardHeader><CardContent className="flex flex-col gap-2">{customers.map((customer) => <button key={customer.id} type="button" onClick={() => selectCustomer(customer)} className={`flex w-full flex-col items-start gap-1 rounded-lg border p-4 text-left transition sm:flex-row sm:items-center sm:justify-between ${selectedId === customer.id ? "border-primary bg-muted" : "hover:bg-muted/50"}`}><span><span className="block font-medium">{customer.display_name || "Unnamed customer"}</span><span className="text-sm text-muted-foreground">{customer.email}</span></span><span className="text-sm text-muted-foreground">{customer.company_name || "Individual client"}</span></button>)}{customers.length === 0 && <Empty text="No client accounts yet." />}</CardContent></Card><Card><CardHeader><CardTitle>Edit customer</CardTitle><CardDescription>Update profile details. Login credentials stay with the account holder.</CardDescription></CardHeader><CardContent>{selectedId ? <form onSubmit={updateCustomer} className="flex flex-col gap-4"><div className="flex flex-col gap-2"><Label htmlFor="customer-edit-name">Name</Label><Input id="customer-edit-name" maxLength={100} required value={editName} onChange={(event) => setEditName(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="customer-edit-company">Company</Label><Input id="customer-edit-company" maxLength={160} value={editCompany} onChange={(event) => setEditCompany(event.target.value)} /></div><Button type="submit" disabled={pending}>Save customer</Button></form> : <Empty text="Select a customer to edit profile details." />}</CardContent></Card></div>
}

function CustomerSelect({ id, customers, value, onChange }: { id: string; customers: Customer[]; value: string; onChange: (value: string) => void }) {
  return <select id={id} required value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm"><option value="">Choose a customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name || customer.email} — {customer.email}</option>)}</select>
}

function customerName(customers: Customer[], id: string) {
  const customer = customers.find((item) => item.id === id)
  return customer?.display_name || customer?.email || "Customer"
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{text}</p>
}
