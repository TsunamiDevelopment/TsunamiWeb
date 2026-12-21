"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import {
  BriefcaseBusiness,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Paperclip,
  Users,
  Waves,
  Plus,
  Trash2,
  ShieldCheck,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type {
  PortalInvoice,
  PortalProfile,
  PortalProject,
} from "@/components/portal/customer-dashboard"
import { AdminAccountManager } from "@/components/portal/admin-account-manager"
import type {
  AdminAccount,
  AdminAccountEvent,
} from "@/components/portal/admin-account-types"
import type { AdminRole } from "@/components/portal/admin-role-types"

export type Customer = PortalProfile & { created_at: string }
export type ManagedProject = PortalProject & { user_id: string }
type ManagedInvoice = PortalInvoice & {
  user_id: string
  project_id: string | null
}
type View = "overview" | "projects" | "invoices" | "accounts"
const viewValues: View[] = ["overview", "projects", "invoices", "accounts"]

function canView(view: View, isFullAdmin: boolean, allowedPermissions: string[]) {
  if (view === "overview" || isFullAdmin) return true
  if (view === "projects") return allowedPermissions.includes("projects.view")
  if (view === "invoices") return allowedPermissions.includes("invoices.view")
  return false
}

function viewFromUrl(isFullAdmin: boolean, allowedPermissions: string[]): View {
  if (typeof window === "undefined") return "overview"
  const requestedView = new URLSearchParams(window.location.search).get("view") as View | null
  return requestedView && viewValues.includes(requestedView) && canView(requestedView, isFullAdmin, allowedPermissions) ? requestedView : "overview"
}

const projectStates = [
  "planning",
  "in_progress",
  "review",
  "complete",
  "on_hold",
]

const projectStatusClasses: Record<string, string> = {
  planning: "border-violet-200 bg-violet-50 text-violet-700",
  in_progress: "border-blue-200 bg-blue-50 text-blue-700",
  review: "border-amber-200 bg-amber-50 text-amber-700",
  complete: "border-emerald-200 bg-emerald-50 text-emerald-700",
  on_hold: "border-rose-200 bg-rose-50 text-rose-700",
}
const projectStatusLabels: Record<string, string> = {
  planning: "Planning",
  in_progress: "In progress / making",
  review: "Review materials",
  complete: "Finished",
  on_hold: "Needs more details",
}
const standardProjectStages = ["Request created", "Approved", "Team assigned", "In progress / making", "Review materials", "Make payment", "Finished"]
const workflowStageOptions = [
  { value: "request_created", label: "Request created" },
  { value: "needs_details", label: "Needs more details" },
  { value: "approved", label: "Approved" },
  { value: "team_assigned", label: "Team assigned" },
  { value: "in_progress", label: "In progress / making" },
  { value: "review", label: "Review materials" },
  { value: "payment", label: "Make payment" },
  { value: "finished", label: "Finished" },
]
const effectiveWorkflowStage = (project: PortalProject) => project.workflow_stage === "request_created" && project.status !== "planning" ? ({ on_hold: "needs_details", in_progress: "in_progress", review: "review", complete: "finished" }[project.status] ?? project.workflow_stage) : (project.workflow_stage ?? ({ planning: "request_created", on_hold: "needs_details", in_progress: "in_progress", review: "review", complete: "finished" }[project.status] ?? "request_created"))
const needsMoreDetails = (project: PortalProject) => effectiveWorkflowStage(project) === "needs_details" || project.approval_status === "needs_details" || project.status === "on_hold"
const projectStages = (project: PortalProject) => needsMoreDetails(project) ? ["Request created", "Needs more details", ...standardProjectStages.slice(1)] : standardProjectStages
const projectStageIndex = (project: PortalProject) => needsMoreDetails(project) ? 1 : ({ request_created: 0, approved: 1, team_assigned: 2, in_progress: 3, review: 4, payment: 5, finished: 6 }[effectiveWorkflowStage(project)] ?? 0)

const invoiceStates = [
  "draft",
  "sent",
  "paid",
  "overdue",
  "cancelled",
]

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

const date = (value: string | null) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—"

type SupabaseActionError = { code?: string; message?: string } | null

function commandError(
  error: SupabaseActionError,
  command: string,
  fallback: string,
  treatMissingRowAsPermissionDenied = false,
) {
  const message = error?.message?.toLowerCase() ?? ""
  const permissionDenied = error?.code === "42501" ||
    message.includes("permission") ||
    message.includes("row-level security") ||
    message.includes("not authorized")

  if (permissionDenied || (!error && treatMissingRowAsPermissionDenied)) {
    return `PERMISSION_DENIED${error?.code ? ` [${error.code}]` : ""}: You don't have permission to ${command}.`
  }

  return fallback
}

export function AdminDashboard({
  initialCustomers,
  initialProjects,
  initialInvoices,
  initialAccounts,
  initialAccountEvents,
  initialRoles,
  adminEmail,
  adminUserId,
  isFullAdmin,
  allowedPermissions,
}: {
  initialCustomers: Customer[]
  initialProjects: ManagedProject[]
  initialInvoices: ManagedInvoice[]
  initialAccounts: AdminAccount[]
  initialAccountEvents: AdminAccountEvent[]
  initialRoles: AdminRole[]
  adminEmail: string
  adminUserId: string
  isFullAdmin: boolean
  allowedPermissions: string[]
}) {
  const [customers, setCustomers] = useState(initialCustomers)
  const [projects, setProjects] = useState(initialProjects)
  const [invoices, setInvoices] = useState(initialInvoices)
  const [view, setView] = useState<View>(() => viewFromUrl(isFullAdmin, allowedPermissions))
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

  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    setCustomers(initialCustomers)
    setProjects(initialProjects)
    setInvoices(initialInvoices)
  }, [initialCustomers, initialProjects, initialInvoices])

  useEffect(() => {
    const requestedView = typeof window === "undefined"
      ? "overview"
      : new URLSearchParams(window.location.search).get("view") as View | null

    if (!requestedView || !viewValues.includes(requestedView) || canView(requestedView, isFullAdmin, allowedPermissions)) return

    setView("overview")
    setMessage(`PERMISSION_DENIED: You don't have permission to access ${requestedView}.`)
    window.history.replaceState(null, "", "/admin?view=overview")
  }, [allowedPermissions, isFullAdmin, view])

  async function signOut() {
    await supabase.auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  async function createProject(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<boolean> {
    event.preventDefault()

    if (!projectCustomer) {
      setMessage("Select a customer before adding the project.")
      return false
    }

    setPending(true)
    setMessage("")

    const { data, error } = await supabase
      .from("projects")
      .insert({
        user_id: projectCustomer,
        name: projectName.trim(),
        description: projectDescription.trim(),
        due_date: projectDueDate || null,
      })
      .select("id,user_id,name,description,status,due_date,updated_at")
      .single()

    if (error) {
      setMessage(commandError(error, "create projects", "Couldn’t save the project. Check the fields and try again."))
    } else {
      setProjects((current) => [data, ...current])
      setProjectName("")
      setProjectDescription("")
      setProjectDueDate("")
      setMessage("Project added successfully.")
    }

    setPending(false)
    return !error
  }

  async function createInvoice(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<boolean> {
    event.preventDefault()

    const amount = Number(invoiceAmount)

    if (
      !invoiceCustomer ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 10000000
    ) {
      setMessage("Choose a customer and enter a valid invoice amount.")
      return false
    }

    setPending(true)
    setMessage("")

    const { data, error } = await supabase
      .from("invoices")
      .insert({
        user_id: invoiceCustomer,
        invoice_number: invoiceNumber.trim(),
        description: invoiceDescription.trim(),
        amount_cents: Math.round(amount * 100),
        due_date: invoiceDueDate || null,
      })
      .select(
        "id,user_id,project_id,invoice_number,description,amount_cents,status,due_date",
      )
      .single()

    if (error) {
      setMessage(commandError(error, "create invoices", "Couldn’t save the invoice. Check that the invoice number is unique and try again."))
    } else {
      setInvoices((current) => [data, ...current])
      setInvoiceNumber("")
      setInvoiceDescription("")
      setInvoiceAmount("")
      setInvoiceDueDate("")
      setMessage("Invoice added successfully.")
    }

    setPending(false)
    return !error
  }

  async function updateInvoiceStatus(id: string, status: string) {
    setMessage("")

    const { data, error } = await supabase
      .from("invoices")
      .update({
        status,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .select("id")
      .maybeSingle()

    if (error || !data) {
      setMessage(commandError(error, "update invoice status", "Invoice status was not updated.", true))
      return
    }

    setInvoices((current) =>
      current.map((item) =>
        item.id === id ? { ...item, status } : item,
      ),
    )
  }

  async function deleteRecord(
    table: "projects" | "invoices",
    id: string,
  ) {
    setMessage("")

    const recordName = table === "projects" ? "project" : "invoice"

    const confirmed = window.confirm(
      `Are you sure you want to delete this ${recordName}? This action cannot be undone.`,
    )

    if (!confirmed) return

    setPending(true)

    const { data, error } = await supabase
      .from(table)
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle()

    if (error) {
      console.error(`Failed to delete ${table} record:`, error)
      setMessage(commandError(error, `delete ${recordName}s`, `Couldn’t remove this ${recordName}. Please try again.`))
      setPending(false)
      return
    }

    if (!data) {
      setMessage(commandError(null, `delete ${recordName}s`, `The ${recordName} was not deleted. Supabase did not return a deleted record.`, true))
      setPending(false)
      return
    }

    if (table === "projects") {
      setProjects((current) =>
        current.filter((item) => item.id !== id),
      )
    } else {
      setInvoices((current) =>
        current.filter((item) => item.id !== id),
      )
    }

    setMessage(`The ${recordName} was successfully deleted.`)

    setPending(false)
    router.refresh()
  }

  async function updateCustomerProfile(
    id: string,
    name: string,
    company: string,
  ) {
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: name.trim(),
        company_name: company.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)

    if (error) {
      return commandError(error, "edit customer profiles", "Couldn’t update this customer profile.")
    }

    setCustomers((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              display_name: name.trim(),
              company_name: company.trim(),
            }
          : item,
      ),
    )

    return null
  }

  const can = (permission: string) =>
    isFullAdmin || allowedPermissions.includes(permission)

  const navigation: {
    id: View
    label: string
    icon: React.ReactNode
  }[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard aria-hidden="true" className="size-4" />,
    },
    ...(can("projects.view")
      ? [
          {
            id: "projects" as View,
            label: "Projects",
            icon: (
              <BriefcaseBusiness
                aria-hidden="true"
                className="size-4"
              />
            ),
          },
        ]
      : []),
    ...(can("invoices.view")
      ? [
          {
            id: "invoices" as View,
            label: "Invoices",
            icon: <FileText aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
    ...(isFullAdmin
      ? [
          {
            id: "accounts" as View,
            label: "Accounts",
            icon: <ShieldCheck aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
  ]

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <a
            href="/admin"
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami{" "}
              <span className="font-normal text-muted-foreground">
                Operations
              </span>
            </span>
          </a>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {adminEmail}
            </span>
            <Button variant="outline" size="sm" onClick={signOut}>
              <LogOut aria-hidden="true" data-icon="inline-start" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:px-8 lg:py-10">
        <aside>
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Workspace
          </p>

          <nav
            aria-label="Admin sections"
            className="flex gap-2 overflow-x-auto lg:flex-col"
          >
            {navigation.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id)
                  setMessage("")
                  window.history.replaceState(null, "", `/admin?view=${item.id}`)
                  router.refresh()
                }}
                aria-current={view === item.id ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  view === item.id
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-background hover:text-foreground"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-8 hidden rounded-lg border bg-background p-4 text-sm leading-relaxed text-muted-foreground lg:block">
            <p className="font-semibold text-foreground">
              Private workspace
            </p>
            <p className="mt-2">
              Customer data and billing records are protected by Supabase
              row-level security.
            </p>
          </div>
        </aside>

        <section className="min-w-0">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Tsunami operations
              </p>
              <h1 className="text-3xl font-semibold tracking-tight">
                {navigation.find((item) => item.id === view)?.label}
              </h1>
              <p className="mt-2 text-sm text-muted-foreground">
                Manage projects, billing, and customer accounts.
              </p>
            </div>

            <p className="text-sm text-muted-foreground">
              {new Date().toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
          </div>

          {message && (
            <p
              role={message.startsWith("PERMISSION_DENIED") ? "alert" : "status"}
              className={`mb-5 rounded-lg border px-4 py-3 text-sm ${message.startsWith("PERMISSION_DENIED") ? "border-destructive/40 bg-destructive/10 font-medium text-destructive" : "bg-background"}`}
            >
              {message}
            </p>
          )}

          {view === "overview" && (
            <Overview
              customers={customers}
              projects={projects}
              invoices={invoices}
              setView={setView}
            />
          )}

          {view === "projects" && (
            <ProjectsView
              customers={customers}
              projects={projects}
              invoices={invoices}
              createProject={createProject}
              projectName={projectName}
              setProjectName={setProjectName}
              projectDescription={projectDescription}
              setProjectDescription={setProjectDescription}
              projectCustomer={projectCustomer}
              setProjectCustomer={setProjectCustomer}
              projectDueDate={projectDueDate}
              setProjectDueDate={setProjectDueDate}
              pending={pending}
            />
          )}

          {view === "invoices" && (
            <InvoicesView
              customers={customers}
              projects={projects}
              invoices={invoices}
              createInvoice={createInvoice}
              invoiceCustomer={invoiceCustomer}
              setInvoiceCustomer={setInvoiceCustomer}
              invoiceNumber={invoiceNumber}
              setInvoiceNumber={setInvoiceNumber}
              invoiceDescription={invoiceDescription}
              setInvoiceDescription={setInvoiceDescription}
              invoiceAmount={invoiceAmount}
              setInvoiceAmount={setInvoiceAmount}
              invoiceDueDate={invoiceDueDate}
              setInvoiceDueDate={setInvoiceDueDate}
              updateStatus={updateInvoiceStatus}
              remove={(id) => deleteRecord("invoices", id)}
              pending={pending}
            />
          )}

          {view === "accounts" && (
            <AdminAccountManager
              initialData={{
                accounts: initialAccounts,
                events: initialAccountEvents,
                roles: initialRoles,
              }}
              initialCustomers={customers}
              adminUserId={adminUserId}
              onUpdateCustomer={updateCustomerProfile}
            />
          )}
        </section>
      </div>
    </main>
  )
}

function Overview({
  customers,
  projects,
  invoices,
  setView,
}: {
  customers: Customer[]
  projects: ManagedProject[]
  invoices: ManagedInvoice[]
  setView: (view: View) => void
}) {
  const activeProjects = projects.filter(
    (item) => !["complete", "on_hold"].includes(item.status),
  ).length

  const unpaid = invoices.filter((item) =>
    ["sent", "overdue"].includes(item.status),
  )

  const total = unpaid.reduce(
    (sum, item) => sum + item.amount_cents,
    0,
  )

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric
          title="Customers"
          value={customers.length.toString()}
          detail="Registered client accounts"
          icon={<Users aria-hidden="true" />}
        />
        <Metric
          title="Active projects"
          value={activeProjects.toString()}
          detail="Across all customers"
          icon={<BriefcaseBusiness aria-hidden="true" />}
        />
        <Metric
          title="Unpaid invoices"
          value={unpaid.length.toString()}
          detail="Awaiting settlement"
          icon={<FileText aria-hidden="true" />}
        />
        <Metric
          title="Outstanding"
          value={currency.format(total / 100)}
          detail="Open invoice total"
          icon={<FileText aria-hidden="true" />}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent projects</CardTitle>
              <CardDescription className="mt-1">
                Latest customer work.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setView("projects")}
            >
              Manage
            </Button>
          </CardHeader>

          <CardContent className="flex flex-col gap-3">
            {projects.slice(0, 5).map((project) => (
              <div
                key={project.id}
                className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{project.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {customerName(customers, project.user_id)}
                  </p>
                </div>
                <Badge className={projectStatusClasses[project.status] ?? "border-slate-200 bg-slate-50 text-slate-700"}>
                  {projectStatusLabels[project.status] ?? project.status.replaceAll("_", " ")}
                </Badge>
              </div>
            ))}

            {projects.length === 0 && (
              <Empty text="Projects you create will appear here." />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent invoices</CardTitle>
              <CardDescription className="mt-1">
                Billing across customers.
              </CardDescription>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setView("invoices")}
            >
              Manage
            </Button>
          </CardHeader>

          <CardContent className="flex flex-col gap-3">
            {invoices.slice(0, 5).map((invoice) => (
              <div
                key={invoice.id}
                className="flex items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {invoice.invoice_number}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {customerName(customers, invoice.user_id)}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {currency.format(invoice.amount_cents / 100)}
                  </p>
                </div>
                <Badge variant="outline">{invoice.status}</Badge>
              </div>
            ))}

            {invoices.length === 0 && (
              <Empty text="Invoices you create will appear here." />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}

export function AdminProjectPage({
  initialProject,
  customer,
  adminUserId,
  roles,
}: {
  initialProject: ManagedProject
  customer: Customer
  adminUserId: string
  roles: AdminRole[]
}) {
  const router = useRouter()
  const supabase = createClient()
  const [project, setProject] = useState(initialProject)
  const [detailRequest, setDetailRequest] = useState("")
  const [detailFile, setDetailFile] = useState<File | null>(null)
  const [detailRequestOpen, setDetailRequestOpen] = useState(false)
  const [invoiceFormOpen, setInvoiceFormOpen] = useState(false)
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [invoiceDescription, setInvoiceDescription] = useState(
    initialProject.name,
  )
  const [invoiceAmount, setInvoiceAmount] = useState("")
  const [invoiceDueDate, setInvoiceDueDate] = useState("")
  const [targetDate, setTargetDate] = useState(initialProject.due_date ?? "")
  const [selectedTeam, setSelectedTeam] = useState(
    initialProject.assigned_team ?? "",
  )
  const [teamAssignmentOpen, setTeamAssignmentOpen] = useState(false)
  const [dateEditorOpen, setDateEditorOpen] = useState(false)
  const [teamEditorOpen, setTeamEditorOpen] = useState(false)
  const [selectedWorkflowStage, setSelectedWorkflowStage] = useState(
    effectiveWorkflowStage(initialProject),
  )
  const [statusEditorOpen, setStatusEditorOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState("")
  const [deleteNotice, setDeleteNotice] = useState("")
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState(false)

  const workflowStage = effectiveWorkflowStage(project)
  const currentWorkflowLabel =
    workflowStageOptions.find((stage) => stage.value === workflowStage)?.label ??
    workflowStage.replaceAll("_", " ")
  const teamRoleNames = roles
    .map((role) => role.name.trim())
    .filter(Boolean)

  async function changeWorkflow(
    nextWorkflowStage: string,
    assignedTeam: string | null = project.assigned_team ?? null,
  ): Promise<boolean> {
    setPending(true)
    setNotice("")

    const status =
      nextWorkflowStage === "needs_details"
        ? "on_hold"
        : nextWorkflowStage === "in_progress"
          ? "in_progress"
          : nextWorkflowStage === "review" || nextWorkflowStage === "payment"
            ? "review"
            : nextWorkflowStage === "finished"
              ? "complete"
              : "planning"
    const approvalStatus =
      nextWorkflowStage === "needs_details"
        ? "needs_details"
        : nextWorkflowStage === "request_created"
          ? "pending"
          : "approved"
    const updatedAt = new Date().toISOString()

    try {
      const { error } = await supabase
        .from("projects")
        .update({
          workflow_stage: nextWorkflowStage,
          approval_status: approvalStatus,
          assigned_team: assignedTeam,
          status,
          updated_at: updatedAt,
        })
        .eq("id", project.id)

      if (error) throw error

      const stageLabel = nextWorkflowStage.replaceAll("_", " ")
      await supabase.from("project_updates").insert({
        project_id: project.id,
        actor_user_id: adminUserId,
        update_type: "workflow",
        title: `Project moved to ${stageLabel}`,
        message:
          nextWorkflowStage === "team_assigned" && assignedTeam
            ? `Assigned team: ${assignedTeam}`
            : "",
      })

      setProject((current) => ({
        ...current,
        workflow_stage: nextWorkflowStage,
        approval_status: approvalStatus,
        assigned_team: assignedTeam,
        status,
        updated_at: updatedAt,
      }))
      setSelectedTeam(assignedTeam ?? "")
      setSelectedWorkflowStage(nextWorkflowStage)
      setDetailRequestOpen(false)
      setTeamAssignmentOpen(false)
      setInvoiceFormOpen(false)
      setNotice("Project workflow updated.")
      return true
    } catch {
      setNotice("The project workflow could not be updated.")
      return false
    } finally {
      setPending(false)
    }
  }

  async function saveTargetDate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setNotice("")
    const updatedAt = new Date().toISOString()

    try {
      const { data, error } = await supabase
        .from("projects")
        .update({
          due_date: targetDate || null,
          updated_at: updatedAt,
        })
        .eq("id", project.id)
        .select("id")
        .maybeSingle()

      if (error || !data) {
        setNotice(
          commandError(
            error,
            "update the project target date",
            "The target date could not be updated.",
            true,
          ),
        )
        return
      }

      setProject((current) => ({
        ...current,
        due_date: targetDate || null,
        updated_at: updatedAt,
      }))
      setDateEditorOpen(false)
      setNotice("Target date updated.")
    } catch {
      setNotice("The target date could not be updated.")
    } finally {
      setPending(false)
    }
  }

  async function saveAssignedTeam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setNotice("")
    const updatedAt = new Date().toISOString()
    const assignedTeam = selectedTeam || null
    let assignmentSaved = false

    try {
      const { data, error } = await supabase
        .from("projects")
        .update({
          assigned_team: assignedTeam,
          updated_at: updatedAt,
        })
        .eq("id", project.id)
        .select("id")
        .maybeSingle()

      if (error || !data) {
        setNotice(
          commandError(
            error,
            "change the assigned team",
            "The assigned team could not be updated.",
            true,
          ),
        )
        return
      }

      setProject((current) => ({
        ...current,
        assigned_team: assignedTeam,
        updated_at: updatedAt,
      }))
      setTeamEditorOpen(false)
      assignmentSaved = true

      const { error: activityError } = await supabase
        .from("project_updates")
        .insert({
          project_id: project.id,
          actor_user_id: adminUserId,
          update_type: "workflow",
          title: "Assigned team updated",
          message: assignedTeam
            ? `Assigned team: ${assignedTeam}`
            : "Team assignment cleared.",
        })

      setNotice(
        activityError
          ? "Team assignment updated, but its activity could not be recorded."
          : "Assigned team updated.",
      )
    } catch {
      setNotice(
        assignmentSaved
          ? "Team assignment updated, but its activity could not be recorded."
          : "The assigned team could not be updated.",
      )
    } finally {
      setPending(false)
    }
  }

  async function requestDetails(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detailRequest.trim()) return

    setPending(true)
    setNotice("")
    let attachmentPath: string | null = null

    try {
      if (detailFile) {
        attachmentPath = `${project.id}/${crypto.randomUUID()}-${detailFile.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "-",
        )}`
        const { error } = await supabase.storage
          .from("project-attachments")
          .upload(attachmentPath, detailFile, { upsert: false })
        if (error) throw error
      }

      const { error: updateError } = await supabase
        .from("project_updates")
        .insert({
          project_id: project.id,
          actor_user_id: adminUserId,
          update_type: "details_requested",
          title: "More information requested",
          message: detailRequest.trim(),
          attachment_path: attachmentPath,
          attachment_name: detailFile?.name ?? null,
        })
      if (updateError) throw updateError

      const updated = await changeWorkflow("needs_details", project.assigned_team)
      if (!updated) return
      setDetailRequest("")
      setDetailFile(null)
    } catch {
      setNotice("The request for more details could not be sent.")
      setPending(false)
    }
  }

  async function saveProjectStatus(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const updated = await changeWorkflow(
      selectedWorkflowStage,
      project.assigned_team,
    )
    if (updated) setStatusEditorOpen(false)
  }

  async function assignTeamAndAdvance(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    if (!selectedTeam) return

    await changeWorkflow("team_assigned", selectedTeam)
  }

  async function requestProjectPayment(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    const amount = Number(invoiceAmount)

    if (
      !invoiceNumber.trim() ||
      !invoiceDescription.trim() ||
      !Number.isFinite(amount) ||
      amount <= 0 ||
      amount > 10000000
    ) {
      setNotice("Enter an invoice number, description, and valid amount.")
      return
    }

    setPending(true)
    setNotice("")

    try {
      const { data, error } = await supabase
        .from("invoices")
        .insert({
          project_id: project.id,
          user_id: project.user_id,
          invoice_number: invoiceNumber.trim(),
          description: invoiceDescription.trim(),
          amount_cents: Math.round(amount * 100),
          status: "sent",
          due_date: invoiceDueDate || null,
        })
        .select("id")
        .maybeSingle()

      if (error || !data) {
        setNotice(
          commandError(
            error,
            "create an invoice for this project",
            "The invoice could not be created. Check that the invoice number is unique.",
            true,
          ),
        )
        setPending(false)
        return
      }
    } catch {
      setNotice("The invoice could not be created.")
      setPending(false)
      return
    }

    const updated = await changeWorkflow("payment", project.assigned_team)
    if (!updated) {
      setInvoiceFormOpen(false)
      setNotice(
        "The invoice was created for the customer, but the project could not be moved to payment. Use Change status to complete the transition.",
      )
      return
    }

    setNotice(
      `Invoice ${invoiceNumber.trim()} was created and assigned to ${customer.display_name || customer.email || "the customer"}.`,
    )
  }

  async function deleteProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!project.name || deleteConfirmation !== project.name) {
      setDeleteNotice("Enter the project name exactly as shown.")
      return
    }

    setPending(true)
    setDeleteNotice("")
    try {
      const { error } = await supabase
        .from("projects")
        .delete()
        .eq("id", project.id)
      if (error) {
        setDeleteNotice("The project could not be deleted.")
        return
      }

      router.replace("/admin?view=projects")
    } catch {
      setDeleteNotice("The project could not be deleted.")
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => router.push("/admin?view=projects")}
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami <span className="font-normal text-muted-foreground">Admin</span>
            </span>
          </button>
          <span className="text-sm text-muted-foreground">{customer.display_name || customer.email}</span>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-9">
        <button
          type="button"
          onClick={() => router.push("/admin?view=projects")}
          className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          ← Projects
        </button>

        <div className="mb-6 mt-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Project management
            </p>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              {project.name}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Manage delivery, share updates, and keep the customer informed.
            </p>
          </div>
          <Badge className={projectStatusClasses[project.status] ?? "border-slate-200 bg-slate-50 text-slate-700"}>
            {projectStatusLabels[project.status] ?? project.status.replaceAll("_", " ")}
          </Badge>
        </div>
        <Card className="mb-6">
          <CardContent className="grid gap-5 p-4 sm:grid-cols-2 sm:p-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer</p>
              <p className="mt-1.5 font-medium">{customer.display_name || customer.email}</p>
              {customer.company_name && (
                <p className="mt-0.5 text-sm text-muted-foreground">{customer.company_name}</p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Last updated</p>
              <p className="mt-1.5 font-medium">
                {project.updated_at
                  ? new Date(project.updated_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Not available"}
              </p>
            </div>
          </CardContent>
        </Card>

        {notice && (
          <p role="status" className="mb-5 rounded-lg border bg-background px-4 py-3 text-sm">
            {notice}
          </p>
        )}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col gap-5">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Delivery progress</CardTitle>
                <CardDescription>
                  Track this project from request through completion.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                <ProjectProgressBar project={project} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Project details &amp; next steps</CardTitle>
                <CardDescription>
                  Review the brief, manage the workflow, and update project settings.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-7 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
                  <section className="space-y-6">
                    <div>
                      <h3 className="text-sm font-semibold">Project brief</h3>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-foreground">
                        {project.description || "No project details have been added yet."}
                      </p>
                    </div>

                    <div>
                      <p className="mb-2 text-sm font-semibold">Next workflow step</p>
                      <div className="flex flex-wrap gap-2">
                        {workflowStage === "request_created" && (
                          <>
                            <Button
                              type="button"
                              disabled={pending}
                              onClick={() => void changeWorkflow("approved")}
                            >
                              Approve project
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              disabled={pending}
                              aria-expanded={detailRequestOpen}
                              aria-controls="admin-detail-request"
                              onClick={() =>
                                setDetailRequestOpen((open) => !open)
                              }
                            >
                              {detailRequestOpen
                                ? "Close details request"
                                : "Request more details"}
                            </Button>
                          </>
                        )}
                        {workflowStage === "needs_details" && (
                          <Button
                            type="button"
                            disabled={pending}
                            onClick={() => void changeWorkflow("approved")}
                          >
                            Approve after details
                          </Button>
                        )}
                        {workflowStage === "approved" && (
                          <Button
                            type="button"
                            aria-expanded={teamAssignmentOpen}
                            aria-controls="admin-team-assignment"
                            disabled={pending}
                            onClick={() => {
                              if (!teamAssignmentOpen) {
                                setSelectedTeam(project.assigned_team ?? "")
                              }
                              setTeamAssignmentOpen((open) => !open)
                            }}
                          >
                            {teamAssignmentOpen
                              ? "Cancel team assignment"
                              : "Assign team"}
                          </Button>
                        )}
                        {workflowStage === "team_assigned" && (
                          <Button
                            type="button"
                            disabled={pending}
                            onClick={() => void changeWorkflow("in_progress")}
                          >
                            Start work
                          </Button>
                        )}
                        {workflowStage === "in_progress" && (
                          <Button
                            type="button"
                            disabled={pending}
                            onClick={() => void changeWorkflow("review")}
                          >
                            Send to review
                          </Button>
                        )}
                        {workflowStage === "review" && (
                          <Button
                            type="button"
                            disabled={pending}
                            aria-expanded={invoiceFormOpen}
                            aria-controls="admin-project-invoice"
                            onClick={() => {
                              if (!invoiceFormOpen) {
                                setInvoiceNumber("")
                                setInvoiceDescription(project.name)
                                setInvoiceAmount("")
                                setInvoiceDueDate("")
                              }
                              setInvoiceFormOpen((open) => !open)
                            }}
                          >
                            {invoiceFormOpen
                              ? "Cancel payment request"
                              : "Request payment"}
                          </Button>
                        )}
                        {workflowStage === "payment" && (
                          <Button
                            type="button"
                            disabled={pending}
                            onClick={() => void changeWorkflow("finished")}
                          >
                            Mark finished
                          </Button>
                        )}
                        {workflowStage === "finished" && (
                          <p className="text-sm text-muted-foreground">
                            This project is finished.
                          </p>
                        )}
                      </div>
                    </div>

                    {workflowStage === "review" && invoiceFormOpen && (
                      <form
                        id="admin-project-invoice"
                        onSubmit={requestProjectPayment}
                        className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4"
                      >
                        <div>
                          <p className="text-sm font-medium">
                            Create invoice and request payment
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            This invoice will be assigned to{" "}
                            {customer.display_name || customer.email || "the customer"}.
                          </p>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="grid gap-1.5">
                            <Label htmlFor="project-invoice-number">
                              Invoice number
                            </Label>
                            <Input
                              id="project-invoice-number"
                              required
                              maxLength={40}
                              value={invoiceNumber}
                              disabled={pending}
                              onChange={(event) =>
                                setInvoiceNumber(event.target.value)
                              }
                            />
                          </div>
                          <div className="grid gap-1.5">
                            <Label htmlFor="project-invoice-amount">
                              Amount (USD)
                            </Label>
                            <Input
                              id="project-invoice-amount"
                              type="number"
                              min="0.01"
                              max="10000000"
                              step="0.01"
                              required
                              value={invoiceAmount}
                              disabled={pending}
                              onChange={(event) =>
                                setInvoiceAmount(event.target.value)
                              }
                            />
                          </div>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="grid gap-1.5">
                            <Label htmlFor="project-invoice-description">
                              Description
                            </Label>
                            <Textarea
                              id="project-invoice-description"
                              required
                              maxLength={1000}
                              rows={2}
                              value={invoiceDescription}
                              disabled={pending}
                              onChange={(event) =>
                                setInvoiceDescription(event.target.value)
                              }
                            />
                          </div>
                          <div className="grid gap-1.5">
                            <Label htmlFor="project-invoice-due-date">
                              Payment due date
                            </Label>
                            <Input
                              id="project-invoice-due-date"
                              type="date"
                              value={invoiceDueDate}
                              disabled={pending}
                              onChange={(event) =>
                                setInvoiceDueDate(event.target.value)
                              }
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            disabled={pending}
                            onClick={() => setInvoiceFormOpen(false)}
                          >
                            Cancel
                          </Button>
                          <Button type="submit" disabled={pending}>
                            {pending
                              ? "Creating invoice…"
                              : "Create invoice & request payment"}
                          </Button>
                        </div>
                      </form>
                    )}

                    {workflowStage === "approved" && teamAssignmentOpen && (
                      <form
                        id="admin-team-assignment"
                        onSubmit={assignTeamAndAdvance}
                        className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4"
                      >
                        <div>
                          <p className="text-sm font-medium">Choose a delivery team</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Select a team role before advancing the project.
                          </p>
                        </div>
                        {teamRoleNames.length > 0 ? (
                          <>
                            <div className="grid gap-1.5">
                              <Label htmlFor="admin-workflow-team">
                                Team role
                              </Label>
                              <select
                                id="admin-workflow-team"
                                required
                                className="h-10 rounded-md border bg-background px-3 text-sm"
                                value={selectedTeam}
                                disabled={pending}
                                onChange={(event) =>
                                  setSelectedTeam(event.target.value)
                                }
                              >
                                <option value="">Select a team role</option>
                                {project.assigned_team &&
                                  !teamRoleNames.includes(project.assigned_team) && (
                                    <option value={project.assigned_team}>
                                      {project.assigned_team} (current)
                                    </option>
                                  )}
                                {teamRoleNames.map((roleName) => (
                                  <option key={roleName} value={roleName}>
                                    {roleName}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <Button
                              type="submit"
                              disabled={pending || !selectedTeam}
                            >
                              {pending ? "Assigning…" : "Assign and continue"}
                            </Button>
                          </>
                        ) : (
                          <p role="status" className="text-sm text-muted-foreground">
                            No team roles are available to assign.
                          </p>
                        )}
                      </form>
                    )}

                    {workflowStage === "request_created" && detailRequestOpen && (
                      <form
                        id="admin-detail-request"
                        onSubmit={requestDetails}
                        className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4"
                      >
                        <div>
                          <p className="text-sm font-medium">Request more details</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Ask the customer for missing information or files.
                          </p>
                        </div>
                        <Textarea
                          required
                          autoFocus
                          maxLength={2000}
                          value={detailRequest}
                          onChange={(event) => setDetailRequest(event.target.value)}
                          placeholder="What information or files do you need?"
                        />
                        <Input
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
                          onChange={(event) =>
                            setDetailFile(event.target.files?.[0] ?? null)
                          }
                        />
                        <Button type="submit" variant="outline" disabled={pending}>
                          {pending ? "Sending…" : "Send details request"}
                        </Button>
                      </form>
                    )}
                  </section>

                  <section className="space-y-4 border-t pt-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
                    <h3 className="text-sm font-semibold">Project settings</h3>

                    <div className="border-t pt-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">Target date</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {date(project.due_date)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          onClick={() => {
                            if (!dateEditorOpen) {
                              setTargetDate(project.due_date ?? "")
                            }
                            setDateEditorOpen((open) => !open)
                          }}
                        >
                          {dateEditorOpen ? "Cancel" : "Change"}
                        </Button>
                      </div>
                      {dateEditorOpen && (
                        <form
                          onSubmit={saveTargetDate}
                          className="mt-3 flex flex-wrap items-end gap-2"
                        >
                          <div className="grid gap-1.5">
                            <Label htmlFor="admin-project-target-date">
                              New target date
                            </Label>
                            <Input
                              id="admin-project-target-date"
                              type="date"
                              value={targetDate}
                              disabled={pending}
                              onChange={(event) => setTargetDate(event.target.value)}
                            />
                          </div>
                          <Button
                            type="submit"
                            disabled={
                              pending || targetDate === (project.due_date ?? "")
                            }
                          >
                            {pending ? "Saving…" : "Save date"}
                          </Button>
                        </form>
                      )}
                    </div>

                    <div className="border-t pt-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">Assigned team</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {project.assigned_team || "Not assigned"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          onClick={() => {
                            if (!teamEditorOpen) {
                              setSelectedTeam(project.assigned_team ?? "")
                            }
                            setTeamEditorOpen((open) => !open)
                          }}
                        >
                          {teamEditorOpen ? "Cancel" : "Change"}
                        </Button>
                      </div>
                      {teamEditorOpen && (
                        <form
                          onSubmit={saveAssignedTeam}
                          className="mt-3 flex flex-wrap items-end gap-2"
                        >
                          <div className="grid flex-1 gap-1.5">
                            <Label htmlFor="admin-project-team">
                              Choose a team
                            </Label>
                            <select
                              id="admin-project-team"
                              className="h-10 rounded-md border bg-background px-3 text-sm"
                              value={selectedTeam}
                              disabled={pending}
                              onChange={(event) =>
                                setSelectedTeam(event.target.value)
                              }
                            >
                              <option value="">No team assigned</option>
                              {project.assigned_team &&
                                !teamRoleNames.includes(project.assigned_team) && (
                                  <option value={project.assigned_team}>
                                    {project.assigned_team} (current)
                                  </option>
                                )}
                              {teamRoleNames.map((roleName) => (
                                <option key={roleName} value={roleName}>
                                  {roleName}
                                </option>
                              ))}
                            </select>
                          </div>
                          <Button
                            type="submit"
                            disabled={
                              pending ||
                              selectedTeam === (project.assigned_team ?? "")
                            }
                          >
                            {pending ? "Saving…" : "Save team"}
                          </Button>
                        </form>
                      )}
                    </div>

                    <div className="border-t pt-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium">Correct project status</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {currentWorkflowLabel}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending}
                          onClick={() => {
                            if (!statusEditorOpen) {
                              setSelectedWorkflowStage(workflowStage)
                            }
                            setStatusEditorOpen((open) => !open)
                          }}
                        >
                          {statusEditorOpen ? "Cancel" : "Change"}
                        </Button>
                      </div>
                      {statusEditorOpen && (
                        <form
                          onSubmit={saveProjectStatus}
                          className="mt-3 flex flex-wrap items-end gap-2"
                        >
                          <div className="grid flex-1 gap-1.5">
                            <Label htmlFor="admin-project-workflow-stage">
                              Move to workflow stage
                            </Label>
                            <select
                              id="admin-project-workflow-stage"
                              className="h-10 rounded-md border bg-background px-3 text-sm"
                              value={selectedWorkflowStage}
                              disabled={pending}
                              onChange={(event) =>
                                setSelectedWorkflowStage(event.target.value)
                              }
                            >
                              {workflowStageOptions.map((stage) => (
                                <option key={stage.value} value={stage.value}>
                                  {stage.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <Button
                            type="submit"
                            disabled={
                              pending || selectedWorkflowStage === workflowStage
                            }
                          >
                            {pending ? "Saving…" : "Save status"}
                          </Button>
                        </form>
                      )}
                    </div>
                  </section>
                </div>
              </CardContent>
            </Card>

            <Card className="border-destructive/20">
              <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium">Delete project</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Permanently remove this project and its history.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={pending}
                  onClick={() => {
                    setDeleteConfirmation("")
                    setDeleteNotice("")
                    setDeleteDialogOpen(true)
                  }}
                >
                  <Trash2 aria-hidden="true" data-icon="inline-start" />
                  Delete project
                </Button>
              </CardContent>
            </Card>
          </div>

          <ProjectUpdateList
            key={`${project.id}-${project.workflow_stage ?? project.status}`}
            projectId={project.id}
            adminUserId={adminUserId}
          />
        </div>
      </div>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          setDeleteDialogOpen(open)
          if (!open) {
            setDeleteConfirmation("")
            setDeleteNotice("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete project permanently?</DialogTitle>
            <DialogDescription>
              This cannot be undone. Type the project name{" "}
              <span className="font-semibold text-foreground">{project.name}</span>{" "}
              to confirm.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={deleteProject} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="delete-project-name">Project name</Label>
              <Input
                id="delete-project-name"
                required
                autoFocus
                autoComplete="off"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
              />
            </div>
            {deleteNotice && (
              <p role="alert" className="text-sm text-destructive">
                {deleteNotice}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setDeleteDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={
                  pending ||
                  !project.name ||
                  deleteConfirmation !== project.name
                }
              >
                {pending ? "Deleting…" : "Delete project"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}

function Metric({
  title,
  value,
  detail,
  icon,
}: {
  title: string
  value: string
  detail: string
  icon: React.ReactNode
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-sm">{title}</span>
          <span className="text-primary">{icon}</span>
        </div>
        <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}

function ProjectsView({
  customers,
  projects,
  invoices,
  createProject,
  projectName,
  setProjectName,
  projectDescription,
  setProjectDescription,
  projectCustomer,
  setProjectCustomer,
  projectDueDate,
  setProjectDueDate,
  pending,
}: {
  customers: Customer[]
  projects: ManagedProject[]
  invoices: ManagedInvoice[]
  createProject: (event: React.FormEvent<HTMLFormElement>) => Promise<boolean>
  projectName: string
  setProjectName: (value: string) => void
  projectDescription: string
  setProjectDescription: (value: string) => void
  projectCustomer: string
  setProjectCustomer: (value: string) => void
  projectDueDate: string
  setProjectDueDate: (value: string) => void
  pending: boolean
}) {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")

  const visibleProjects = projects.filter((project) => {
    const query = search.trim().toLowerCase()
    const matchesSearch =
      !query ||
      project.name.toLowerCase().includes(query) ||
      project.description.toLowerCase().includes(query) ||
      customerName(customers, project.user_id).toLowerCase().includes(query)

    return matchesSearch &&
      (statusFilter === "all" || project.status === statusFilter)
  })
  const activeCount = projects.filter(
    (project) =>
      effectiveWorkflowStage(project) !== "finished" &&
      !needsMoreDetails(project),
  ).length
  const needsDetailsCount = projects.filter(needsMoreDetails).length
  const completedCount = projects.filter(
    (project) => effectiveWorkflowStage(project) === "finished",
  ).length

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ProjectSummary title="Total projects" value={projects.length} detail="Across all customers" />
        <ProjectSummary title="Active" value={activeCount} detail="Currently moving forward" />
        <ProjectSummary title="Needs details" value={needsDetailsCount} detail="Waiting on customer" />
        <ProjectSummary title="Completed" value={completedCount} detail="Finished projects" />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="min-w-0">
          <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>All projects</CardTitle>
              <CardDescription className="mt-1">
                {visibleProjects.length} of {projects.length} projects
              </CardDescription>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_10rem]">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="project-search">Search</Label>
                <Input
                  id="project-search"
                  type="search"
                  placeholder="Name or customer"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="project-status-filter">Status</Label>
                <select
                  id="project-status-filter"
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">All statuses</option>
                  {projectStates.map((status) => (
                    <option key={status} value={status}>
                      {projectStatusLabels[status]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-2">
            {visibleProjects.map((project) => {
              const linkedInvoices = invoices.filter(
                (invoice) => invoice.project_id === project.id,
              )
              const invoiceNumbers = linkedInvoices
                .map((invoice) => invoice.invoice_number)
                .join(", ")

              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => router.push(`/admin/projects/${project.id}`)}
                  className="grid w-full gap-3 rounded-lg border p-4 text-left transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:grid-cols-[minmax(0,1fr)_minmax(9rem,0.7fr)_auto] md:items-center"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{project.name}</p>
                    <p className="mt-1 truncate text-sm text-muted-foreground">
                      {customerName(customers, project.user_id)}
                    </p>
                    <p
                      className="mt-1 truncate text-xs text-muted-foreground"
                      title={invoiceNumbers || "No invoices attached"}
                    >
                      {invoiceNumbers
                        ? `Invoices: ${invoiceNumbers}`
                        : "No invoices attached"}
                    </p>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    <span className="text-xs uppercase tracking-wide">Target date</span>
                    <p className="mt-0.5 text-foreground">{date(project.due_date)}</p>
                  </div>
                  <Badge className={projectStatusClasses[project.status] ?? "border-slate-200 bg-slate-50 text-slate-700"}>
                    {projectStatusLabels[project.status] ?? project.status.replaceAll("_", " ")}
                  </Badge>
                </button>
              )
            })}

            {projects.length === 0 && (
              <Empty text="No projects yet. Add one for a customer." />
            )}
            {projects.length > 0 && visibleProjects.length === 0 && (
              <Empty text="No projects match these filters." />
            )}
          </CardContent>
        </Card>

        <Card className="border-primary/20">
          <CardHeader>
            <CardTitle>New project</CardTitle>
            <CardDescription>
              Start a project and assign it to a registered customer.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <div className="flex flex-col gap-4">
              <p className="text-sm text-muted-foreground">
                Add a project, set a target date, and assign it to a customer.
              </p>
              <Button
                type="button"
                disabled={customers.length === 0}
                onClick={() => setCreateOpen(true)}
              >
                <Plus aria-hidden="true" data-icon="inline-start" />
                New project
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>
              Add a project and assign it to a registered customer.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (event) => {
              const created = await createProject(event)
              if (created) setCreateOpen(false)
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="project-title">Project name</Label>
              <Input
                id="project-title"
                maxLength={160}
                required
                value={projectName}
                onChange={(event) => setProjectName(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="project-owner">Customer</Label>
              <CustomerSelect
                id="project-owner"
                customers={customers}
                value={projectCustomer}
                onChange={setProjectCustomer}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="project-description">Description</Label>
              <Textarea
                id="project-description"
                maxLength={1000}
                rows={4}
                value={projectDescription}
                onChange={(event) => setProjectDescription(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="project-date">Target date</Label>
              <Input
                id="project-date"
                type="date"
                value={projectDueDate}
                onChange={(event) => setProjectDueDate(event.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || customers.length === 0}
              >
                {pending ? "Creating…" : "Add project"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ProjectSummary({
  title,
  value,
  detail,
}: {
  title: string
  value: number
  detail: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  )
}

function InvoicesView({
  customers,
  projects,
  invoices,
  createInvoice,
  invoiceCustomer,
  setInvoiceCustomer,
  invoiceNumber,
  setInvoiceNumber,
  invoiceDescription,
  setInvoiceDescription,
  invoiceAmount,
  setInvoiceAmount,
  invoiceDueDate,
  setInvoiceDueDate,
  updateStatus,
  remove,
  pending,
}: {
  customers: Customer[]
  projects: ManagedProject[]
  invoices: ManagedInvoice[]
  createInvoice: (event: React.FormEvent<HTMLFormElement>) => Promise<boolean>
  invoiceCustomer: string
  setInvoiceCustomer: (value: string) => void
  invoiceNumber: string
  setInvoiceNumber: (value: string) => void
  invoiceDescription: string
  setInvoiceDescription: (value: string) => void
  invoiceAmount: string
  setInvoiceAmount: (value: string) => void
  invoiceDueDate: string
  setInvoiceDueDate: (value: string) => void
  updateStatus: (id: string, status: string) => void
  remove: (id: string) => void
  pending: boolean
}) {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <Card>
        <CardHeader>
          <CardTitle>Invoice register</CardTitle>
          <CardDescription>
            Track invoice state and amounts.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          {invoices.map((invoice) => {
            const linkedProject = projects.find(
              (project) => project.id === invoice.project_id,
            )

            return (
              <div
                key={invoice.id}
                className="flex flex-col gap-3 rounded-lg border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold">
                    {invoice.invoice_number}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {customerName(customers, invoice.user_id)}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {invoice.description || "Professional services"} ·{" "}
                    {currency.format(invoice.amount_cents / 100)} · Due{" "}
                    {date(invoice.due_date)}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Project:{" "}
                    {linkedProject ? (
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() =>
                          router.push(`/admin/projects/${linkedProject.id}`)
                        }
                      >
                        {linkedProject.name}
                      </button>
                    ) : invoice.project_id ? (
                      "Project unavailable"
                    ) : (
                      "Not linked"
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Status for invoice ${invoice.invoice_number}`}
                    className="h-9 rounded-md border bg-background px-2 text-sm"
                    value={invoice.status}
                    onChange={(event) =>
                      updateStatus(invoice.id, event.target.value)
                    }
                  >
                    {invoiceStates.map((state) => (
                      <option key={state} value={state}>
                        {state}
                      </option>
                    ))}
                  </select>

                  <Button
                    aria-label={`Delete invoice ${invoice.invoice_number}`}
                    variant="outline"
                    size="icon"
                    disabled={pending}
                    onClick={() => remove(invoice.id)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </div>
            )
          })}

          {invoices.length === 0 && (
            <Empty text="No invoices yet. Add one for a customer." />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>New invoice</CardTitle>
          <CardDescription>
            Use a unique invoice number.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              Create an invoice and assign it to a customer.
            </p>
            <Button
              type="button"
              disabled={customers.length === 0}
              onClick={() => setCreateOpen(true)}
            >
              <Plus aria-hidden="true" data-icon="inline-start" />
              New invoice
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New invoice</DialogTitle>
            <DialogDescription>
              Assign an invoice to a customer using a unique invoice number.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (event) => {
              const created = await createInvoice(event)
              if (created) setCreateOpen(false)
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-owner">Customer</Label>
              <CustomerSelect
                id="invoice-owner"
                customers={customers}
                value={invoiceCustomer}
                onChange={setInvoiceCustomer}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-number">Invoice number</Label>
              <Input
                id="invoice-number"
                maxLength={40}
                required
                value={invoiceNumber}
                onChange={(event) => setInvoiceNumber(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-description">Description</Label>
              <Input
                id="invoice-description"
                maxLength={1000}
                value={invoiceDescription}
                onChange={(event) =>
                  setInvoiceDescription(event.target.value)
                }
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-amount">Amount (USD)</Label>
              <Input
                id="invoice-amount"
                type="number"
                min="0"
                max="10000000"
                step="0.01"
                required
                value={invoiceAmount}
                onChange={(event) => setInvoiceAmount(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-date">Due date</Label>
              <Input
                id="invoice-date"
                type="date"
                value={invoiceDueDate}
                onChange={(event) => setInvoiceDueDate(event.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || customers.length === 0}
              >
                {pending ? "Creating…" : "Add invoice"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CustomerSelect({
  id,
  customers,
  value,
  onChange,
}: {
  id: string
  customers: Customer[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <select
      id={id}
      required
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
    >
      <option value="">Choose a customer</option>
      {customers.map((customer) => (
        <option key={customer.id} value={customer.id}>
          {customer.display_name || customer.email} — {customer.email}
        </option>
      ))}
    </select>
  )
}

function customerName(customers: Customer[], id: string) {
  const customer = customers.find((item) => item.id === id)
  return customer?.display_name || customer?.email || "Customer"
}

function ProjectProgressBar({ project }: { project: PortalProject }) {
  const currentStage = projectStageIndex(project)
  const stages = projectStages(project)
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium">Current stage</p>
        <p className="text-sm font-semibold text-primary">{stages[currentStage]}</p>
      </div>
      <div className="overflow-x-auto pb-2">
        <div
          role="list"
          aria-label={`Project stage ${currentStage + 1} of ${stages.length}`}
          className={`grid min-w-[560px] gap-2 ${stages.length === 8 ? "grid-cols-8" : "grid-cols-7"}`}
        >
          {stages.map((stage, index) => (
            <div key={stage} role="listitem" className="flex min-w-0 flex-col gap-2">
              <div className={`h-1.5 w-full rounded-full ${index <= currentStage ? "bg-primary" : "bg-muted"}`} />
              <span className={`text-center text-[11px] leading-tight ${index === currentStage ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                {stage}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function AdminMessageComposer({
  projectId,
  adminUserId,
}: {
  projectId: string
  adminUserId: string
}) {
  const [message, setMessage] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState("")

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!message.trim()) return

    setPending(true)
    setNotice("")
    const client = createClient()
    let attachmentPath: string | null = null

    try {
      if (file) {
        attachmentPath = `${projectId}/${crypto.randomUUID()}-${file.name.replace(
          /[^a-zA-Z0-9._-]/g,
          "-",
        )}`
        const { error } = await client.storage
          .from("project-attachments")
          .upload(attachmentPath, file, { upsert: false })
        if (error) throw error
      }

      const { error } = await client.from("project_updates").insert({
        project_id: projectId,
        actor_user_id: adminUserId,
        update_type: "admin_message",
        title: "Tsunami Support message",
        message: message.trim(),
        attachment_path: attachmentPath,
        attachment_name: file?.name ?? null,
      })
      if (error) throw error

      setMessage("")
      setFile(null)
      setNotice("Message sent to the customer.")
      window.setTimeout(() => window.location.reload(), 700)
    } catch {
      setNotice("The message could not be sent. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={sendMessage} className="space-y-2 border-t pt-4">
      <div className="flex min-w-0 items-center gap-2">
        <Input
          id={`message-attachment-${projectId}`}
          className="peer sr-only"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <Label
          htmlFor={`message-attachment-${projectId}`}
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        >
          <Paperclip aria-hidden="true" className="size-4" />
          <span className="sr-only">Attach a file</span>
        </Label>
        <Input
          type="text"
          required
          maxLength={2000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Type a message..."
          aria-label="Type a message to the customer"
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={pending} className="shrink-0">
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
      {file && (
        <p className="truncate pl-1 text-xs text-muted-foreground" title={file.name}>
          Attached: {file.name}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
    </form>
  )
}

type AdminProjectUpdate = {
  id: string
  update_type: string
  title: string
  message: string
  attachment_path: string | null
  attachment_name: string | null
  created_at: string
}

function ProjectUpdateList({
  projectId,
  adminUserId,
}: {
  projectId: string
  adminUserId: string
}) {
  const [updates, setUpdates] = useState<AdminProjectUpdate[]>([])
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [showAllActivity, setShowAllActivity] = useState(false)

  useEffect(() => {
    let active = true
    const client = createClient()
    client.from("project_updates").select("id,update_type,title,message,attachment_path,attachment_name,created_at").eq("project_id", projectId).order("created_at", { ascending: true }).limit(50).then(async ({ data }) => {
      const nextUpdates = (data ?? []) as AdminProjectUpdate[]
      const signedEntries = await Promise.all(nextUpdates.filter((update) => update.attachment_path).map(async (update) => {
        const { data: signed } = await client.storage.from("project-attachments").createSignedUrl(update.attachment_path!, 3600)
        return signed?.signedUrl ? [update.id, signed.signedUrl] as const : null
      }))
      if (active) {
        setUpdates(nextUpdates)
        setAttachmentUrls(Object.fromEntries(signedEntries.filter((entry): entry is readonly [string, string] => Boolean(entry))))
        setLoading(false)
      }
    })
    return () => { active = false }
  }, [projectId])

  const attachment = (update: AdminProjectUpdate) =>
    update.attachment_name &&
    (attachmentUrls[update.id] ? (
      <a
        href={attachmentUrls[update.id]}
        target="_blank"
        rel="noreferrer"
        className="mt-2 block text-xs font-medium text-primary hover:underline"
      >
        Open attachment: {update.attachment_name}
      </a>
    ) : (
      <p className="mt-2 text-xs text-muted-foreground">
        Attachment: {update.attachment_name}
      </p>
    ))

  const messages = updates
    .filter((update) =>
      ["client_response", "details_requested", "admin_message"].includes(
        update.update_type,
      ),
    )
    .reverse()
  const activities = updates
    .filter(
      (update) =>
        !["client_response", "details_requested", "admin_message"].includes(
          update.update_type,
        ),
    )
    .reverse()
  const visibleActivities = showAllActivity ? activities : activities.slice(0, 3)

  return (
    <div className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-4">
      <Card>
        <CardHeader>
          <CardTitle>Messages</CardTitle>
          <CardDescription>
            Conversation with the customer, separate from project updates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Loading messages…
            </p>
          ) : messages.length === 0 ? (
            <Empty text="No messages yet." />
          ) : (
            <div className="space-y-3">
              {messages.map((update) => {
                const isClientMessage = update.update_type === "client_response"

                return (
                  <article
                    key={update.id}
                    className={`rounded-lg border p-3 ${
                      isClientMessage
                        ? "border-primary/20 bg-primary/5"
                        : "bg-muted/20"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        {isClientMessage ? "Customer" : "Tsunami Support"}
                      </p>
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={update.created_at}
                      >
                        {new Date(update.created_at).toLocaleString()}
                      </time>
                    </div>
                    <p className="mt-1 text-sm font-medium">{update.title}</p>
                    {update.message && (
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-foreground">
                        {update.message}
                      </p>
                    )}
                    {attachment(update)}
                  </article>
                )
              })}
            </div>
          )}
          <AdminMessageComposer
            projectId={projectId}
            adminUserId={adminUserId}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Project activity</CardTitle>
          <CardDescription>
            Recent workflow and status changes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Loading project activity…
            </p>
          ) : activities.length === 0 ? (
            <Empty text="No project activity yet." />
          ) : (
            <>
              <div id="project-activity-list" className="space-y-3">
                {visibleActivities.map((update) => (
                  <article
                    key={update.id}
                    className="rounded-lg border bg-background p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="text-xs font-semibold text-muted-foreground">
                        Project update
                      </p>
                      <time
                        className="text-xs text-muted-foreground"
                        dateTime={update.created_at}
                      >
                        {new Date(update.created_at).toLocaleString()}
                      </time>
                    </div>
                    <p className="mt-1 text-sm font-medium">{update.title}</p>
                    {update.message && (
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-muted-foreground">
                        {update.message}
                      </p>
                    )}
                    {attachment(update)}
                  </article>
                ))}
              </div>
              {activities.length > 3 && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between"
                  aria-expanded={showAllActivity}
                  aria-controls="project-activity-list"
                  onClick={() => setShowAllActivity((current) => !current)}
                >
                  {showAllActivity
                    ? "Show fewer updates"
                    : `View more (${activities.length - 3})`}
                  <ChevronDown
                    aria-hidden="true"
                    className={`size-4 transition-transform ${
                      showAllActivity ? "rotate-180" : ""
                    }`}
                  />
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      {text}
    </p>
  )
}
