"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock3,
  CreditCard,
  Eye,
  Filter,
  Mail,
  MoreHorizontal,
  Pencil,
  Link2,
  FileText,
  LayoutDashboard,
  KeyRound,
  LogOut,
  MessageCircle,
  Paperclip,
  Send,
  Search,
  UserPlus,
  Users,
  UserRound,
  Waves,
  Wrench,
  Plus,
  Trash2,
  ShieldCheck,
  Settings,
  X,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type {
  PortalInvoice,
  PortalInvoicePayment,
  PortalProfile,
  PortalProject,
  PortalReviewSubmission,
} from "@/components/portal/customer-dashboard"
import { AdminAccountManager } from "@/components/portal/admin-account-manager"
import type {
  AdminAccount,
  AdminAccountEvent,
} from "@/components/portal/admin-account-types"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { useStatusNotice } from "@/components/portal/use-status-notice"

export type Customer = PortalProfile & { created_at: string }
export type ManagedProject = PortalProject & {
  user_id: string
  created_at?: string
}
type ManagedInvoice = PortalInvoice & {
  user_id: string
  project_id: string | null
  created_at?: string | null
  updated_at?: string | null
  amount_paid_cents?: number
  payments?: PortalInvoicePayment[]
}
type InvoiceEditFields = {
  userId: string
  projectId: string | null
  invoiceNumber: string
  description: string
  amountCents: number
  dueDate: string | null
}
export type AdminInquiry = {
  id: string
  user_id: string | null
  full_name: string
  email: string
  business_name: string
  service: string
  description: string
  budget: string
  status: "new" | "contacted" | "in_discussion" | "accepted" | "declined"
  internal_notes: string
  response_message: string
  invited_at: string | null
  converted_at: string | null
  project_id: string | null
  created_at: string
  updated_at: string
  submitted_at?: string
  is_suspicious?: boolean
  spam_score?: number
  spam_signals?: string[]
}
type View = "overview" | "projects" | "invoices" | "inquiries" | "accounts"
const viewValues: View[] = ["overview", "projects", "invoices", "inquiries", "accounts"]

function canView(view: View, isFullAdmin: boolean, allowedPermissions: string[]) {
  if (view === "overview" || isFullAdmin) return true
  if (view === "projects") return allowedPermissions.includes("projects.view")
  if (view === "invoices") return allowedPermissions.includes("invoices.view")
  if (view === "inquiries") return isFullAdmin
  return false
}

function findAvailableInvoiceNumber(existingNumbers: string[]) {
  const existing = new Set(
    existingNumbers.map((invoiceNumber) => invoiceNumber.toLowerCase()),
  )
  const today = new Date()
  const date = `${String(today.getMonth() + 1).padStart(2, "0")}${String(
    today.getDate(),
  ).padStart(2, "0")}`

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = crypto
      .randomUUID()
      .replaceAll("-", "")
      .slice(0, 12)
      .toUpperCase()
    const candidate = `${date}-${suffix}`
    if (!existing.has(candidate.toLowerCase())) return candidate
  }

  return null
}

const projectStatusClasses: Record<string, string> = {
  planning: "border-violet-200 bg-violet-50 text-violet-700",
  in_progress: "border-blue-200 bg-blue-50 text-blue-700",
  review: "border-amber-200 bg-amber-50 text-amber-700",
  complete: "border-emerald-200 bg-emerald-50 text-emerald-700",
  on_hold: "border-rose-200 bg-rose-50 text-rose-700",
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
const projectWorkflowStage = (project: PortalProject) => needsMoreDetails(project) ? "needs_details" : effectiveWorkflowStage(project)
const isProjectActive = (project: PortalProject) => {
  const stage = projectWorkflowStage(project)
  return stage !== "finished" && stage !== "needs_details"
}
const projectWorkflowLabel = (project: PortalProject) => workflowStageOptions.find((stage) => stage.value === projectWorkflowStage(project))?.label ?? projectWorkflowStage(project).replaceAll("_", " ")
const isProjectOverdue = (project: PortalProject) => {
  if (!project.due_date || projectWorkflowStage(project) === "finished") return false

  const dueDate = new Date(`${project.due_date}T00:00:00`)
  if (Number.isNaN(dueDate.getTime())) return false
  dueDate.setHours(0, 0, 0, 0)

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return dueDate < today
}
const projectStages = (project: PortalProject) => needsMoreDetails(project) ? ["Request created", "Needs more details", ...standardProjectStages.slice(1)] : standardProjectStages
const projectStageIndex = (project: PortalProject) => needsMoreDetails(project) ? 1 : ({ request_created: 0, approved: 1, team_assigned: 2, in_progress: 3, review: 4, payment: 5, finished: 6 }[effectiveWorkflowStage(project)] ?? 0)

const workflowStageDescriptions: Record<string, string> = {
  request_created: "Review the customer's request and approve it or ask for more information.",
  needs_details: "Waiting on the customer to provide the requested information.",
  approved: "Choose a delivery team to prepare this project for work.",
  team_assigned: "The project is assigned and ready for the team to begin.",
  in_progress: "Work is underway. Move the project to review when materials are ready.",
  review: "Prepare the materials for customer review and request payment when ready.",
  payment: "The project is awaiting payment before it can be marked finished.",
  finished: "Delivery is complete. The project workflow is finished.",
}
const workflowNextActions: Record<string, string> = {
  request_created: "Review and approve the request",
  needs_details: "Review the customer's response when it arrives",
  approved: "Assign a delivery team",
  team_assigned: "Start the project work",
  in_progress: "Prepare materials for customer review",
  review: "Request payment when review is complete",
  payment: "Confirm payment, then finish the project",
  finished: "No further action required",
}

function parseProjectBrief(description: string) {
  const brief = {
    requestedServices: "",
    needs: "",
    websiteCreatedByTsunami: "",
    goals: "",
    additionalDetails: [] as string[],
  }
  let activeSection:
    | "requestedServices"
    | "needs"
    | "websiteCreatedByTsunami"
    | "goals"
    | null = null

  for (const block of description.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)) {
    const match = block.match(
      /^(Services requested|What you need|Website already created by Tsunami Development|Project goals):\s*([\s\S]*)$/i,
    )
    if (!match) {
      if (activeSection) {
        brief[activeSection] = `${brief[activeSection]}${brief[activeSection] ? "\n\n" : ""}${block}`
      } else {
        brief.additionalDetails.push(block)
      }
      continue
    }

    const [, label, value] = match
    const section =
      label.toLowerCase() === "services requested"
        ? "requestedServices"
        : label.toLowerCase() === "what you need"
          ? "needs"
          : label.toLowerCase() === "project goals"
            ? "goals"
            : "websiteCreatedByTsunami"
    brief[section] = value.trim()
    activeSection = section
  }

  return brief
}

const invoiceStates = [
  "draft",
  "sent",
  "paid",
  "overdue",
  "cancelled",
]
const invoiceStatusLabels: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
}
const invoiceStatusClasses: Record<string, string> = {
  draft: "border-slate-200 bg-slate-50 text-slate-700",
  sent: "border-blue-200 bg-blue-50 text-blue-800",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
  overdue: "border-rose-200 bg-rose-50 text-rose-800",
  cancelled: "border-slate-200 bg-muted/50 text-muted-foreground",
}
const invoiceStatusTransitions: Record<string, string[]> = {
  draft: ["sent"],
  sent: ["paid", "cancelled"],
  overdue: ["paid", "cancelled"],
}
const invoiceStatusLabel = (status: string) =>
  invoiceStatusLabels[status] ??
  status.replaceAll("_", " ").replace(/^\w/, (character) => character.toUpperCase())
const invoiceEffectiveStatus = (invoice: ManagedInvoice) => {
  if (
    invoice.amount_cents > 0 &&
    (invoice.amount_paid_cents ?? 0) >= invoice.amount_cents
  ) {
    return "paid"
  }
  if (
    invoice.status !== "sent" &&
    invoice.status !== "overdue"
  ) {
    return invoice.status
  }
  if (!invoice.due_date) return invoice.status

  const dueDate = new Date(`${invoice.due_date}T00:00:00`)
  if (Number.isNaN(dueDate.getTime())) return invoice.status
  dueDate.setHours(0, 0, 0, 0)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return dueDate < today ? "overdue" : "sent"
}

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

const invoiceRemainingCents = (invoice: ManagedInvoice) =>
  Math.max(invoice.amount_cents - (invoice.amount_paid_cents ?? 0), 0)

const date = (value: string | null) =>
  value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—"
const projectTimestamp = (value: string) =>
  new Date(value).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
  })
const projectTime = (value: string) =>
  new Date(value).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
  })
const projectDayKey = (value: string) => {
  const parsed = new Date(value)
  return `${parsed.getFullYear()}-${parsed.getMonth()}-${parsed.getDate()}`
}
const projectDayLabel = (value: string) => {
  const parsed = new Date(value)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)

  if (projectDayKey(value) === projectDayKey(today.toISOString())) return "Today"
  if (projectDayKey(value) === projectDayKey(yesterday.toISOString())) return "Yesterday"
  return parsed.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
  })
}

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
  initialInquiries,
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
  initialInquiries: AdminInquiry[]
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
  const [inquiries, setInquiries] = useState(initialInquiries)
  // Keep the first render identical on the server and client. The URL view is
  // applied in an effect below, after hydration has completed.
  const [view, setViewState] = useState<View>("overview")
  const setMessage = useStatusNotice()
  const [pending, setPending] = useState(false)
  const [createProjectOpen, setCreateProjectOpen] = useState(false)

  const [projectName, setProjectName] = useState("")
  const [projectDescription, setProjectDescription] = useState("")
  const [projectCustomer, setProjectCustomer] = useState("")
  const [projectDueDate, setProjectDueDate] = useState("")

  const [invoiceCustomer, setInvoiceCustomer] = useState("")
  const [invoiceProject, setInvoiceProject] = useState("")
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [invoiceDescription, setInvoiceDescription] = useState("")
  const [invoiceAmount, setInvoiceAmount] = useState("")
  const [invoiceDueDate, setInvoiceDueDate] = useState("")

  const router = useRouter()
  const searchParams = useSearchParams()
  const supabase = createClient()

  function setView(nextView: View) {
    if (!canView(nextView, isFullAdmin, allowedPermissions)) {
      setMessage(`PERMISSION_DENIED: You don't have permission to access ${nextView}.`)
      return
    }

    if (view === nextView) return
    setViewState(nextView)
    setMessage("")
    setCreateProjectOpen(false)
    router.push(`/admin?view=${nextView}`)
  }

  useEffect(() => {
    setCustomers(initialCustomers)
    setProjects(initialProjects)
    setInvoices(initialInvoices)
    setInquiries(initialInquiries)
  }, [initialCustomers, initialProjects, initialInvoices, initialInquiries])

  useEffect(() => {
    const client = createClient()
    let refreshTimeout: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      refreshTimeout = setTimeout(() => router.refresh(), 200)
    }
    const channel = client
      .channel(`admin-billing-${adminUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoices" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoice_payments" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "projects" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "project_updates" },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        refresh,
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Admin billing realtime subscription failed:", error)
        }
      })

    return () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      void client.removeChannel(channel)
    }
  }, [adminUserId, router])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh()
    }

    window.addEventListener("focus", refreshWhenVisible)
    document.addEventListener("visibilitychange", refreshWhenVisible)
    return () => {
      window.removeEventListener("focus", refreshWhenVisible)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
    }
  }, [router])

  useEffect(() => {
    const requestedView = searchParams?.get("view") as View | null | undefined
    setViewState(
      requestedView &&
        viewValues.includes(requestedView) &&
        canView(requestedView, isFullAdmin, allowedPermissions)
        ? requestedView
        : "overview",
    )
  }, [allowedPermissions, isFullAdmin, searchParams])

  useEffect(() => {
    const requestedView = typeof window === "undefined"
      ? "overview"
      : new URLSearchParams(window.location.search).get("view") as View | null

    if (!requestedView || !viewValues.includes(requestedView) || canView(requestedView, isFullAdmin, allowedPermissions)) return

    setViewState("overview")
    setMessage(`PERMISSION_DENIED: You don't have permission to access ${requestedView}.`)
    window.history.replaceState(null, "", "/admin?view=overview")
  }, [allowedPermissions, isFullAdmin, setMessage, view])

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
    const trimmedInvoiceNumber = invoiceNumber.trim()
    const linkedProject = projects.find(
      (project) => project.id === invoiceProject,
    )

    if (
      !invoiceCustomer ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      amount > 10000000
    ) {
      setMessage("Choose a customer and enter a valid invoice amount.")
      return false
    }

    if (!trimmedInvoiceNumber) {
      setMessage("Enter an invoice number.")
      return false
    }

    if (
      invoices.some((invoice) => invoice.invoice_number === trimmedInvoiceNumber)
    ) {
      setMessage("That invoice number is already in use.")
      return false
    }

    if (
      invoiceProject &&
      (!linkedProject || linkedProject.user_id !== invoiceCustomer)
    ) {
      setMessage("Choose a project belonging to the selected customer.")
      return false
    }

    setPending(true)
    setMessage("")

    const { data, error } = await supabase
      .from("invoices")
      .insert({
        user_id: invoiceCustomer,
        project_id: invoiceProject || null,
        invoice_number: trimmedInvoiceNumber,
        description: invoiceDescription.trim(),
        amount_cents: Math.round(amount * 100),
        due_date: invoiceDueDate || null,
      })
      .select(
        "id,user_id,project_id,invoice_number,description,amount_cents,status,due_date,created_at,updated_at",
      )
      .single()

    if (error) {
      setMessage(
        commandError(
          error,
          "create invoices",
          invoiceProject
            ? "Couldn’t save the invoice with this project. Check the project/customer match and invoice number, then try again."
            : "Couldn’t save the invoice. Check that the invoice number is unique and try again.",
        ),
      )
    } else {
      setInvoices((current) => [data, ...current])
      setInvoiceCustomer("")
      setInvoiceProject("")
      setInvoiceNumber("")
      setInvoiceDescription("")
      setInvoiceAmount("")
      setInvoiceDueDate("")
      setMessage("Invoice added successfully.")
    }

    setPending(false)
    return !error
  }

  async function updateInvoiceStatus(
    id: string,
    status: string,
  ): Promise<boolean> {
    const invoice = invoices.find((item) => item.id === id)
    if (!invoice) {
      setMessage("The invoice could not be found.")
      return false
    }

    const currentStatus = invoiceEffectiveStatus(invoice)
    if (!invoiceStatusTransitions[currentStatus]?.includes(status)) {
      setMessage(
        `An invoice cannot move from ${invoiceStatusLabel(currentStatus)} to ${invoiceStatusLabel(status)}.`,
      )
      return false
    }
    if (
      status === "paid" &&
      (invoice.amount_paid_cents ?? 0) > 0 &&
      invoiceRemainingCents(invoice) > 0
    ) {
      setMessage(
        "This invoice has partial Stripe payments. Its remaining balance must be paid before it can be marked paid.",
      )
      return false
    }

    setMessage("")
    setPending(true)
    const updatedAt = new Date().toISOString()
    try {
      if (status === "cancelled" || status === "paid") {
        const response = await fetch(`/api/invoices/${id}/checkout`, {
          method: "DELETE",
        })
        const result = (await response.json().catch(() => null)) as {
          error?: unknown
        } | null
        if (!response.ok) {
          setMessage(
            typeof result?.error === "string"
              ? result.error
              : "Unable to expire the invoice payment link.",
          )
          return false
        }
      }

      const response = await fetch(`/api/admin/invoices/${id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      })
      const result = await response.json().catch(() => null) as {
        error?: unknown
        notification?: { status?: string; error?: string }
      } | null

      if (!response.ok) {
        setMessage(typeof result?.error === "string" ? result.error : "Invoice status was not updated.")
        return false
      }

      setInvoices((current) =>
        current.map((item) =>
          item.id === id ? { ...item, status, updated_at: updatedAt } : item,
        ),
      )
      setMessage(
        `${invoice.invoice_number} status changed to ${invoiceStatusLabel(status)}.`,
      )
      return true
    } catch {
      setMessage("Invoice status could not be updated.")
      return false
    } finally {
      setPending(false)
    }
  }

  async function editInvoice(
    id: string,
    fields: InvoiceEditFields,
  ): Promise<boolean> {
    const invoice = invoices.find((item) => item.id === id)
    if (!invoice) {
      setMessage("The invoice could not be found.")
      return false
    }

    if (!["draft", "sent", "overdue"].includes(invoiceEffectiveStatus(invoice))) {
      setMessage("Paid and cancelled invoices cannot be edited.")
      return false
    }
    if (
      (invoice.amount_paid_cents ?? 0) > 0 &&
      fields.amountCents !== invoice.amount_cents
    ) {
      setMessage(
        "The invoice amount can’t be changed after Stripe payments have been recorded.",
      )
      return false
    }
    if (
      (invoice.amount_paid_cents ?? 0) > 0 &&
      fields.userId !== invoice.user_id
    ) {
      setMessage(
        "The customer can’t be changed after Stripe payments have been recorded.",
      )
      return false
    }

    const invoiceNumber = fields.invoiceNumber.trim()
    if (!invoiceNumber) {
      setMessage("Enter an invoice number.")
      return false
    }
    if (
      invoices.some(
        (item) => item.id !== id && item.invoice_number === invoiceNumber,
      )
    ) {
      setMessage("That invoice number is already in use.")
      return false
    }
    if (
      fields.userId !== invoice.user_id &&
      !customers.some((customer) => customer.id === fields.userId)
    ) {
      setMessage("Choose a valid customer.")
      return false
    }
    const projectAssociationChanged =
      fields.projectId !== invoice.project_id ||
      (Boolean(invoice.project_id) && fields.userId !== invoice.user_id)
    const canViewProjects =
      isFullAdmin || allowedPermissions.includes("projects.view")
    if (projectAssociationChanged && !canViewProjects) {
      setMessage("Project access is required to change this invoice association.")
      return false
    }
    if (
      fields.projectId &&
      (fields.projectId !== invoice.project_id ||
        fields.userId !== invoice.user_id) &&
      !projects.some(
        (project) =>
          project.id === fields.projectId &&
          project.user_id === fields.userId,
      )
    ) {
      setMessage("Choose a project belonging to the selected customer.")
      return false
    }
    if (
      !Number.isInteger(fields.amountCents) ||
      fields.amountCents < 0 ||
      fields.amountCents > 1_000_000_000
    ) {
      setMessage("Enter a valid invoice amount.")
      return false
    }

    setMessage("")
    setPending(true)
    const updatedAt = new Date().toISOString()
    try {
      const { data, error } = await supabase
        .from("invoices")
        .update({
          user_id: fields.userId,
          project_id: fields.projectId,
          invoice_number: invoiceNumber,
          description: fields.description.trim(),
          amount_cents: fields.amountCents,
          due_date: fields.dueDate || null,
          updated_at: updatedAt,
        })
        .eq("id", id)
        .select(
          "id,user_id,project_id,invoice_number,description,amount_cents,status,due_date,created_at,updated_at",
        )
        .maybeSingle()

      if (error || !data) {
        setMessage(
          commandError(error, "edit invoices", "Invoice details were not saved.", true),
        )
        return false
      }

      setInvoices((current) =>
        current.map((item) => (item.id === id ? data : item)),
      )
      setMessage(`${invoiceNumber} was updated.`)
      return true
    } catch {
      setMessage("Invoice details could not be saved.")
      return false
    } finally {
      setPending(false)
    }
  }

  async function deleteRecord(
    table: "projects" | "invoices",
    id: string,
  ) {
    setMessage("")

    const recordName = table === "projects" ? "project" : "invoice"
    let deleteAttachedInvoice = false
    let attachedInvoice: Pick<ManagedInvoice, "invoice_number" | "status"> | null = null
    if (table === "invoices") {
      const invoice = invoices.find((item) => item.id === id)
      if (!invoice) {
        setMessage("The invoice could not be found.")
        return
      }
      if (invoiceEffectiveStatus(invoice) === "paid") {
        setMessage("Invoices marked paid cannot be deleted.")
        return
      }
    } else {
      const { data: invoice, error: invoiceError } = await supabase
        .from("invoices")
        .select("invoice_number,status")
        .eq("project_id", id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (invoiceError) {
        setMessage("The attached invoice could not be checked.")
        return
      }
      attachedInvoice = invoice
      if (attachedInvoice) {
        const invoiceIsPaid = invoiceEffectiveStatus(attachedInvoice) === "paid"
        if (invoiceIsPaid) {
          if (!window.confirm(
            `Attached invoice ${attachedInvoice.invoice_number} is ${invoiceStatusLabel(invoiceEffectiveStatus(attachedInvoice))} and cannot be deleted because payment history must be preserved. Continue deleting the project and keep the invoice?`,
          )) return
        } else {
          deleteAttachedInvoice = window.confirm(
            `Attached invoice ${attachedInvoice.invoice_number} is ${invoiceStatusLabel(invoiceEffectiveStatus(attachedInvoice))}. Delete the invoice together with the project? Choose Cancel to keep the invoice.`,
          )
        }
      }
    }

    const confirmed = window.confirm(
      `Are you sure you want to delete this ${recordName}? This action cannot be undone.`,
    )

    if (!confirmed) return

    setPending(true)

    const result =
      table === "projects"
        ? await supabase.rpc("delete_project_with_invoice", {
            p_project_id: id,
            p_delete_attached_invoice: deleteAttachedInvoice,
          })
        : await supabase
            .from("invoices")
            .delete()
            .eq("id", id)
            .neq("status", "paid")
            .select("id")
            .maybeSingle()
    const error = result.error
    const data =
      table === "projects"
        ? result.data
          ? { id: result.data }
          : null
        : result.data

    if (error) {
      console.error(`Failed to delete ${table} record:`, error)
      setMessage(commandError(error, `delete ${recordName}s`, `Couldn’t remove this ${recordName}. Please try again.`))
      setPending(false)
      return
    }

    if (!data) {
      setMessage(
        table === "invoices"
          ? "The invoice was not deleted. It may have been marked paid or you may not have permission."
          : commandError(
              null,
              "delete projects",
              "The project was not deleted. Supabase did not return a deleted record.",
              true,
            ),
      )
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

  async function generateInvoiceNumber(
    onError?: (error: string) => void,
  ): Promise<boolean> {
    if (!can("invoices.view")) {
      const error =
        "PERMISSION_DENIED: Invoice view access is required to check existing invoice numbers."
      setMessage(error)
      onError?.(error)
      return false
    }

    setPending(true)
    setMessage("")
    const { data, error } = await supabase
      .from("invoices")
      .select("invoice_number")

    if (error) {
      const feedback = commandError(
        error,
        "view invoices",
        "Couldn’t check existing invoice numbers. Try again.",
      )
      setMessage(feedback)
      onError?.(feedback)
      setPending(false)
      return false
    }

    const invoiceNumber = findAvailableInvoiceNumber(
      data.map((invoice) => invoice.invoice_number),
    )
    if (!invoiceNumber) {
      const feedback =
        "Couldn’t generate an unused invoice number. Please try again."
      setMessage(feedback)
      onError?.(feedback)
      setPending(false)
      return false
    }

    setInvoiceNumber(invoiceNumber)
    setMessage(`Generated invoice number ${invoiceNumber}.`)
    setPending(false)
    return true
  }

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
            id: "inquiries" as View,
            label: "Inquiries",
            icon: <MessageCircle aria-hidden="true" className="size-4" />,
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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm"><Settings aria-hidden="true" data-icon="inline-start" /><span className="hidden sm:inline">Account settings</span><ChevronDown aria-hidden="true" className="size-4" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onClick={() => router.push("/account/settings")}><Settings aria-hidden="true" data-icon="inline-start" />Account settings</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void signOut()} className="text-destructive focus:text-destructive"><LogOut aria-hidden="true" data-icon="inline-start" />Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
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
                onClick={() => setView(item.id)}
                aria-current={view === item.id ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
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

          <div className="mt-4 flex items-start gap-2.5 rounded-lg border bg-background p-3 text-xs leading-relaxed text-muted-foreground sm:text-sm lg:mt-8 lg:p-4">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
            <div>
              <p className="font-semibold text-foreground">Private workspace</p>
              <p className="mt-1.5">
                Customer data and billing records are protected by Supabase
                row-level security.
              </p>
            </div>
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
                {view === "projects"
                  ? "Monitor delivery, find customer projects, and open their workspaces."
                  : view === "inquiries"
                    ? "Review new project inquiries and invite approved customers into the portal."
                  : "Manage projects, billing, and customer accounts."}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
              <p className="text-sm text-muted-foreground">
                {new Date().toLocaleDateString("en-US", {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                })}
              </p>
              {view === "projects" && (
                <Button
                  type="button"
                  disabled={customers.length === 0}
                  onClick={() => setCreateProjectOpen(true)}
                >
                  <Plus aria-hidden="true" data-icon="inline-start" />
                  New project
                </Button>
              )}
            </div>
          </div>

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
              createOpen={createProjectOpen}
              setCreateOpen={setCreateProjectOpen}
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
              editInvoice={editInvoice}
              canCreateInvoice={can("invoices.create")}
              canEditInvoice={can("invoices.edit")}
              canDeleteInvoice={can("invoices.delete")}
              canAssignProjects={can("invoices.edit") && can("projects.view")}
              canViewProjects={can("projects.view")}
              canViewInvoices={can("invoices.view")}
              generateInvoiceNumber={generateInvoiceNumber}
              invoiceCustomer={invoiceCustomer}
              setInvoiceCustomer={setInvoiceCustomer}
              invoiceProject={invoiceProject}
              setInvoiceProject={setInvoiceProject}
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

          {view === "inquiries" && (
            <InquiriesView inquiries={inquiries} setInquiries={setInquiries} />
          )}

          {view === "accounts" && (
            <AdminAccountManager
              initialData={{
                accounts: initialAccounts,
                events: initialAccountEvents,
                roles: initialRoles,
              }}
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
    (sum, item) => sum + invoiceRemainingCents(item),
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
                  {projectWorkflowLabel(project)}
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
                <Badge variant="outline">
                  {invoiceStatusLabel(invoiceEffectiveStatus(invoice))}
                </Badge>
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
  attachedInvoice,
  reviewSubmissions,
  adminEmail,
  adminUserId,
  isFullAdmin,
  canViewWorkspace,
  canViewInvoices,
  backHref,
  roles,
}: {
  initialProject: ManagedProject
  customer: Customer
  attachedInvoice: Pick<ManagedInvoice, "invoice_number" | "status" | "amount_cents"> | null
  reviewSubmissions: PortalReviewSubmission[]
  adminEmail: string
  adminUserId: string
  isFullAdmin: boolean
  canViewWorkspace: boolean
  canViewInvoices: boolean
  backHref: string
  roles: AdminRole[]
}) {
  const router = useRouter()
  const supabase = createClient()
  const [project, setProject] = useState(initialProject)
  const [detailRequest, setDetailRequest] = useState("")
  const [detailFile, setDetailFile] = useState<File | null>(null)
  const [reviewFiles, setReviewFiles] = useState<File[]>([])
  const [reviewFormOpen, setReviewFormOpen] = useState(false)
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
  const [approvalDatePromptOpen, setApprovalDatePromptOpen] = useState(false)
  const [approvalReason, setApprovalReason] = useState("")
  const [teamEditorOpen, setTeamEditorOpen] = useState(false)
  const [selectedWorkflowStage, setSelectedWorkflowStage] = useState(
    projectWorkflowStage(initialProject),
  )
  const [statusChangeReason, setStatusChangeReason] = useState("")
  const [statusEditorOpen, setStatusEditorOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState("")
  const [deleteAttachedInvoice, setDeleteAttachedInvoice] = useState(
    Boolean(attachedInvoice && invoiceEffectiveStatus(attachedInvoice) !== "paid"),
  )
  const setDeleteNotice = useStatusNotice()
  const setNotice = useStatusNotice()
  const [pending, setPending] = useState(false)
  const [projectUpdatesVersion, setProjectUpdatesVersion] = useState(0)
  const [activeProjectTab, setActiveProjectTab] = useState<
    "workflow" | "brief" | "review-history"
  >("workflow")

  const workflowStage = projectWorkflowStage(project)
  const projectBrief = parseProjectBrief(project.description ?? "")
  const currentWorkflowLabel = projectWorkflowLabel(project)
  const confirmExistingTeam =
    workflowStage === "approved" && Boolean(project.assigned_team)
  const nextActionTitle = confirmExistingTeam
    ? `Confirm ${project.assigned_team} and continue`
    : workflowNextActions[workflowStage] ?? "Review the project status"
  const nextActionDescription = confirmExistingTeam
    ? `${project.assigned_team} is already assigned. Confirm the assignment to move this project into the team-assigned stage.`
    : workflowStageDescriptions[workflowStage] ??
      "Review the workflow and choose the appropriate next step."

  useEffect(() => {
    setProject(initialProject)
    setSelectedWorkflowStage(projectWorkflowStage(initialProject))
    setSelectedTeam(initialProject.assigned_team ?? "")
    setTargetDate(initialProject.due_date ?? "")
  }, [initialProject])

  useEffect(() => {
    const client = createClient()
    let refreshTimeout: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      refreshTimeout = setTimeout(() => router.refresh(), 200)
    }
    const refreshActivity = () => {
      setProjectUpdatesVersion((version) => version + 1)
      refresh()
    }
    const channel = client
      .channel(`admin-project-${initialProject.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: `id=eq.${initialProject.id}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoices",
          filter: `project_id=eq.${initialProject.id}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "project_updates",
          filter: `project_id=eq.${initialProject.id}`,
        },
        refreshActivity,
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Project workflow realtime subscription failed:", error)
        }
      })

    return () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      void client.removeChannel(channel)
    }
  }, [initialProject.id, router])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (
        document.visibilityState === "visible" &&
        !pending &&
        !statusEditorOpen &&
        !invoiceFormOpen &&
        !teamAssignmentOpen &&
        !detailRequestOpen &&
        !dateEditorOpen &&
        !teamEditorOpen
      ) {
        router.refresh()
      }
    }

    window.addEventListener("focus", refreshWhenVisible)
    document.addEventListener("visibilitychange", refreshWhenVisible)
    return () => {
      window.removeEventListener("focus", refreshWhenVisible)
      document.removeEventListener("visibilitychange", refreshWhenVisible)
    }
  }, [
    dateEditorOpen,
    detailRequestOpen,
    invoiceFormOpen,
    pending,
    router,
    statusEditorOpen,
    teamAssignmentOpen,
    teamEditorOpen,
  ])

  const teamRoleNames = roles
    .map((role) => role.name.trim())
    .filter(Boolean)
  const selectedTeamRole = roles.find(
    (role) => role.name.trim() === selectedTeam,
  )
  const navigation = [
    ...(isFullAdmin || canViewWorkspace
      ? [
          {
            id: "overview",
            label: "Overview",
            icon: <LayoutDashboard aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
    {
      id: "projects",
      label: "Projects",
      icon: <BriefcaseBusiness aria-hidden="true" className="size-4" />,
    },
    ...(isFullAdmin || canViewInvoices
      ? [
          {
            id: "invoices",
            label: "Invoices",
            icon: <FileText aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
    ...(isFullAdmin
      ? [
          {
            id: "accounts",
            label: "Accounts",
            icon: <ShieldCheck aria-hidden="true" className="size-4" />,
          },
        ]
      : []),
  ]

  async function signOut() {
    const { error } = await supabase.auth.signOut()
    if (error) {
      setNotice(`Could not sign out: ${error.message}`)
      return
    }
    router.replace("/login")
  }

  async function changeWorkflow(
    nextWorkflowStage: string,
    assignedTeam: string | null = project.assigned_team ?? null,
    successNotice = "Project workflow updated.",
    changeReason = "",
    approvalTargetDate?: string | null,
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
    let workflowSaved = false

    try {
      const response = await fetch(`/api/admin/projects/${project.id}/workflow`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowStage: nextWorkflowStage,
          assignedTeam,
          reason: changeReason.trim() || null,
          ...(nextWorkflowStage === "approved"
            ? { targetDate: approvalTargetDate ?? null }
            : {}),
        }),
      })
      const result = await response.json().catch(() => null) as {
        error?: unknown
        notification?: { status?: string; error?: string }
        dateChange?: { previousDate: string | null; nextDate: string | null; changed: boolean } | null
      } | null

      if (!response.ok) {
        setNotice(typeof result?.error === "string" ? result.error : "The project workflow could not be updated.")
        return false
      }

      workflowSaved = true
      setProject((current) => ({
        ...current,
        workflow_stage: nextWorkflowStage,
        approval_status: approvalStatus,
        assigned_team: assignedTeam,
        status,
        due_date: nextWorkflowStage === "approved" ? approvalTargetDate ?? null : project.due_date,
        updated_at: updatedAt,
      }))
      setSelectedTeam(assignedTeam ?? "")
      setSelectedWorkflowStage(nextWorkflowStage)
      setDetailRequestOpen(false)
      setTeamAssignmentOpen(false)
      setInvoiceFormOpen(false)

      const stageLabel =
        workflowStageOptions.find((stage) => stage.value === nextWorkflowStage)
          ?.label ?? nextWorkflowStage.replaceAll("_", " ")
      const dateChange = result?.dateChange
      const dateMessage =
        nextWorkflowStage === "approved" && dateChange
          ? dateChange.changed
            ? dateChange.nextDate
              ? dateChange.previousDate
                ? `Target date changed from ${date(dateChange.previousDate)} to ${date(dateChange.nextDate)}.`
                : `Target date set to ${date(dateChange.nextDate)}.`
              : "Target date removed."
            : dateChange.nextDate
              ? `Target date confirmed as ${date(dateChange.nextDate)}.`
              : "No target date is set."
          : ""
      const { error: activityError } = await supabase
        .from("project_updates")
        .insert({
          project_id: project.id,
          actor_user_id: adminUserId,
          update_type: "workflow",
          title: `Project moved to ${stageLabel}`,
          message: [
            changeReason.trim(),
            dateMessage,
            nextWorkflowStage === "team_assigned" && assignedTeam
              ? `Assigned team: ${assignedTeam}`
              : "",
          ].filter(Boolean).join(" "),
        })

      setProjectUpdatesVersion((version) => version + 1)
      const notificationWarning =
        result?.notification?.status === "failed"
          ? result.notification.error ?? "The client notification could not be recorded."
          : null
      setNotice(
        activityError
          ? `${successNotice.replace(/\.$/, "")}, but its customer activity could not be recorded.`
          : notificationWarning
            ? `${successNotice.replace(/\.$/, "")}, but ${notificationWarning.toLowerCase()}`
          : successNotice,
      )
      if (nextWorkflowStage === "approved") setApprovalDatePromptOpen(false)
      return true
    } catch {
      if (workflowSaved) {
        setProjectUpdatesVersion((version) => version + 1)
        setNotice(
          `${successNotice.replace(/\.$/, "")}, but its customer activity could not be recorded.`,
        )
        return true
      }
      setNotice("The project workflow could not be updated.")
      return false
    } finally {
      setPending(false)
    }
  }

  function promptForApproval() {
    setApprovalReason("")
    setTargetDate(project.due_date ?? "")
    setApprovalDatePromptOpen(true)
  }

  async function approveWithTargetDate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await changeWorkflow(
      "approved",
      project.assigned_team,
      "Project approved.",
      approvalReason,
      targetDate || null,
    )
  }

  async function saveTargetDate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (targetDate === (project.due_date ?? "")) return

    setPending(true)
    setNotice("")
    const updatedAt = new Date().toISOString()
    const previousDueDate = project.due_date
    let targetDateSaved = false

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
      targetDateSaved = true

      const { error: activityError } = await supabase
        .from("project_updates")
        .insert({
          project_id: project.id,
          actor_user_id: adminUserId,
          update_type: "workflow",
          title: "Target date updated",
          message: targetDate
            ? previousDueDate
              ? `Target date changed from ${date(previousDueDate)} to ${date(targetDate)}.`
              : `Target date set to ${date(targetDate)}.`
            : "Target date cleared.",
        })

      setProjectUpdatesVersion((version) => version + 1)
      setNotice(
        activityError
          ? "Target date updated, but its activity could not be recorded."
          : "Target date updated.",
      )
    } catch {
      if (targetDateSaved) {
        setProjectUpdatesVersion((version) => version + 1)
      }
      setNotice(
        targetDateSaved
          ? "Target date updated, but its activity could not be recorded."
          : "The target date could not be updated.",
      )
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

      setProjectUpdatesVersion((version) => version + 1)
      setNotice(
        activityError
          ? "Team assignment updated, but its activity could not be recorded."
          : "Assigned team updated.",
      )
    } catch {
      if (assignmentSaved) {
        setProjectUpdatesVersion((version) => version + 1)
      }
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

  async function sendProjectToReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const allowedExtensions = new Set(["jpg", "jpeg", "mp4"])
    const invalidFile = reviewFiles.find((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase()
      return !extension || !allowedExtensions.has(extension)
    })
    if (!reviewFiles.length || invalidFile) {
      setNotice("Choose one or more JPG, JPEG, or MP4 files before sending the project to review.")
      return
    }
    if (reviewFiles.some((file) => {
      const extension = file.name.split(".").pop()?.toLowerCase()
      return (extension === "mp4" && file.size > 250 * 1024 * 1024) ||
        ((extension === "jpg" || extension === "jpeg") && file.size > 15 * 1024 * 1024)
    })) {
      setNotice("JPG/JPEG files must be 15 MB or smaller and MP4 files must be 250 MB or smaller.")
      return
    }

    setPending(true)
    setNotice("")

    try {
      const formData = new FormData()
      reviewFiles.forEach((file) => formData.append("files", file, file.name))
      const response = await fetch(`/api/admin/projects/${project.id}/review-submissions`, {
        method: "POST",
        body: formData,
      })
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "The review files could not be submitted.")

      setProject((current) => ({
        ...current,
        workflow_stage: "review",
        approval_status: "approved",
        status: "review",
        review_attachment_name: `${reviewFiles.length} review files`,
        customer_review_status: "pending",
        customer_review_reason: null,
        updated_at: new Date().toISOString(),
      }))
      setReviewFiles([])
      setReviewFormOpen(false)
      setProjectUpdatesVersion((version) => version + 1)
      setNotice("Review files sent to the customer.")
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The review files could not be submitted.")
    } finally {
      setPending(false)
    }
  }

  async function saveProjectStatus(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!statusChangeReason.trim()) {
      setNotice("Enter a reason for changing the workflow status.")
      return
    }
    if (selectedWorkflowStage === "approved") {
      setStatusEditorOpen(false)
      setApprovalReason(statusChangeReason)
      setStatusChangeReason("")
      setTargetDate(project.due_date ?? "")
      setApprovalDatePromptOpen(true)
      return
    }
    const updated = await changeWorkflow(
      selectedWorkflowStage,
      project.assigned_team,
      "Project workflow updated.",
      statusChangeReason,
    )
    if (updated) {
      setStatusEditorOpen(false)
      setStatusChangeReason("")
    }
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

    const updated = await changeWorkflow(
      "payment",
      project.assigned_team,
      `Invoice ${invoiceNumber.trim()} was created and assigned to ${customer.display_name || customer.email || "the customer"}.`,
    )
    if (!updated) {
      setInvoiceFormOpen(false)
      setNotice(
        "The invoice was created for the customer, but the project could not be moved to payment. Use Change status to complete the transition.",
      )
      return
    }

  }

  async function generateProjectInvoiceNumber() {
    if (!canViewInvoices) {
      setNotice(
        "PERMISSION_DENIED: Invoice view access is required to check existing invoice numbers.",
      )
      return
    }

    setPending(true)
    setNotice("")
    const { data, error } = await supabase
      .from("invoices")
      .select("invoice_number")

    if (error) {
      setNotice(
        commandError(
          error,
          "view invoices",
          "Couldn’t check existing invoice numbers. Try again.",
        ),
      )
      setPending(false)
      return
    }

    const generated = findAvailableInvoiceNumber(
      data.map((invoice) => invoice.invoice_number),
    )
    if (!generated) {
      setNotice("Couldn’t generate an unused invoice number. Please try again.")
      setPending(false)
      return
    }

    setInvoiceNumber(generated)
    setNotice(`Generated invoice number ${generated}.`)
    setPending(false)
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
      const { data, error } = await supabase.rpc("delete_project_with_invoice", {
        p_project_id: project.id,
        p_delete_attached_invoice: Boolean(attachedInvoice && deleteAttachedInvoice),
      })
      if (error || !data) {
        setDeleteNotice(
          commandError(
            error,
            "delete the project",
            "The project could not be deleted.",
            true,
          ),
        )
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
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => router.push(backHref)}
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami <span className="font-normal text-muted-foreground">Admin</span>
            </span>
          </button>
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
        <aside className="lg:sticky lg:top-6 lg:self-start">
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
                onClick={() => router.push(`/admin?view=${item.id}`)}
                aria-current={item.id === "projects" ? "page" : undefined}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  item.id === "projects"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-background hover:text-foreground"
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border bg-background p-3 text-xs leading-relaxed text-muted-foreground sm:text-sm lg:mt-8 lg:p-4">
            <ShieldCheck
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-primary"
            />
            <div>
              <p className="font-semibold text-foreground">Private workspace</p>
              <p className="mt-1.5">
                Customer data and billing records are protected by Supabase
                row-level security.
              </p>
            </div>
          </div>
        </aside>
        <section className="min-w-0">
        <div className="min-w-0">
        <button
          type="button"
          onClick={() => router.push(backHref)}
          className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Projects
        </button>

        <section className="mb-6 rounded-xl border bg-background p-4 shadow-sm sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                Project workspace
              </p>
              <h1 className="break-words text-2xl font-semibold tracking-tight sm:text-3xl">
                {project.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                Manage delivery, coordinate the team, and keep the customer informed.
              </p>
            </div>
            <Badge
              className={`shrink-0 px-3 py-1 text-sm ${projectStatusClasses[project.status] ?? "border-slate-200 bg-slate-50 text-slate-700"}`}
            >
              {currentWorkflowLabel}
            </Badge>
          </div>
          <div className="mt-5 grid gap-4 border-t pt-4 sm:grid-cols-2 xl:grid-cols-5">
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer</p>
              <p className="mt-1 truncate text-sm font-semibold">
                {customer.display_name || customer.email || "Customer"}
              </p>
              {customer.company_name && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {customer.company_name}
                </p>
              )}
              {customer.email && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {customer.email}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Created</p>
              <p className="mt-1 text-sm font-medium">
                {project.created_at
                  ? new Date(project.created_at).toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "Not available"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Project request date</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Last updated</p>
              <p className="mt-1 text-sm font-medium">
                {project.updated_at ? projectTimestamp(project.updated_at) : "Not available"}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">Project activity</p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Assigned role</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  aria-label="Edit assigned role"
                  disabled={pending}
                  onClick={() => {
                    if (!teamEditorOpen) setSelectedTeam(project.assigned_team ?? "")
                    setTeamEditorOpen((open) => !open)
                  }}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
              <p className="mt-1 text-sm font-medium">{project.assigned_team || "Not assigned"}</p>
              {teamEditorOpen && (
                <form onSubmit={saveAssignedTeam} className="mt-3 grid gap-2">
                  <select
                    aria-label="Choose assigned role"
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={selectedTeam}
                    disabled={pending}
                    onChange={(event) => setSelectedTeam(event.target.value)}
                  >
                    <option value="">No role assigned</option>
                    {project.assigned_team && !teamRoleNames.includes(project.assigned_team) && (
                      <option value={project.assigned_team}>{project.assigned_team} (current)</option>
                    )}
                    {teamRoleNames.map((roleName) => (
                      <option key={roleName} value={roleName}>{roleName}</option>
                    ))}
                  </select>
                  <Button type="submit" size="sm" disabled={pending || selectedTeam === (project.assigned_team ?? "")}>
                    {pending ? "Saving…" : "Save role"}
                  </Button>
                </form>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Target date</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 text-muted-foreground hover:text-foreground"
                  aria-label="Edit target date"
                  disabled={pending}
                  onClick={() => {
                    if (!dateEditorOpen) setTargetDate(project.due_date ?? "")
                    setDateEditorOpen((open) => !open)
                  }}
                >
                  <Pencil aria-hidden="true" className="size-3.5" />
                </Button>
              </div>
              <p className="mt-1 text-sm font-medium">{date(project.due_date)}</p>
              {dateEditorOpen && (
                <form onSubmit={saveTargetDate} className="mt-3 grid gap-2">
                  <Input
                    aria-label="New target date"
                    type="date"
                    value={targetDate}
                    disabled={pending}
                    onChange={(event) => setTargetDate(event.target.value)}
                  />
                  <Button type="submit" size="sm" disabled={pending || targetDate === (project.due_date ?? "")}>
                    {pending ? "Saving…" : "Save date"}
                  </Button>
                </form>
              )}
            </div>
          </div>
        </section>

        <Card className="mb-6">
          <CardHeader className="pb-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>Delivery progress</CardTitle>
                <CardDescription>
                  Follow the project through each delivery stage and see what comes next.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
                aria-label="Edit workflow status"
                aria-expanded={statusEditorOpen}
                disabled={pending}
                onClick={() => {
                  if (!statusEditorOpen) {
                    setSelectedWorkflowStage(workflowStage)
                    setStatusChangeReason("")
                  }
                  setStatusEditorOpen((open) => !open)
                }}
              >
                <Pencil aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto pt-1">
            <ProjectProgressBar project={project} />
          </CardContent>
        </Card>

        <div className="mb-6 flex gap-1 border-b border-slate-200" role="tablist" aria-label="Project details">
          <button
            type="button"
            role="tab"
            aria-selected={activeProjectTab === "workflow"}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              activeProjectTab === "workflow"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-slate-300 hover:text-foreground"
            }`}
            onClick={() => setActiveProjectTab("workflow")}
          >
            Workflow
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeProjectTab === "brief"}
            className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
              activeProjectTab === "brief"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:border-slate-300 hover:text-foreground"
            }`}
            onClick={() => setActiveProjectTab("brief")}
          >
            Project brief
          </button>
          {reviewSubmissions.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={activeProjectTab === "review-history"}
              className={`border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                activeProjectTab === "review-history"
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:border-slate-300 hover:text-foreground"
              }`}
              onClick={() => setActiveProjectTab("review-history")}
            >
              Review history
            </button>
          )}
        </div>

        {activeProjectTab === "brief" && (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Project brief</CardTitle>
              <CardDescription>
                Customer requirements and requested services.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-lg border bg-background divide-y divide-border/70">
                {projectBrief.requestedServices && (
                  <div className="bg-muted/20 px-3.5 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Requested services
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {projectBrief.requestedServices
                        .split(/,\s*/)
                        .filter(Boolean)
                        .map((service) => (
                          <Badge
                            key={service}
                            variant="outline"
                            className="border-primary/15 bg-background font-medium text-foreground"
                          >
                            {service}
                          </Badge>
                        ))}
                    </div>
                  </div>
                )}
                {projectBrief.websiteCreatedByTsunami && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                    <p className="text-sm text-muted-foreground">
                      Existing website created by Tsunami
                    </p>
                    <Badge
                      variant="outline"
                      className={
                        projectBrief.websiteCreatedByTsunami.trim().toLowerCase() === "yes"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : projectBrief.websiteCreatedByTsunami.trim().toLowerCase() === "no"
                            ? "border-slate-200 bg-slate-50 text-slate-700"
                            : ""
                      }
                    >
                      {projectBrief.websiteCreatedByTsunami}
                    </Badge>
                  </div>
                )}
                {projectBrief.needs && (
                  <div className="px-3.5 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      What the customer needs
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6">
                      {projectBrief.needs}
                    </p>
                  </div>
                )}
                {projectBrief.goals && (
                  <div className="px-3.5 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Goals and requirements
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6">
                      {projectBrief.goals}
                    </p>
                  </div>
                )}
                {projectBrief.additionalDetails.length > 0 && (
                  <div className="px-3.5 py-3">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Additional project information
                    </p>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6">
                      {projectBrief.additionalDetails.join("\n\n")}
                    </p>
                  </div>
                )}
                {!project.description?.trim() && (
                  <p className="border-dashed p-4 text-sm text-muted-foreground">
                    No project details have been added yet.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        <Dialog
          open={approvalDatePromptOpen}
          onOpenChange={setApprovalDatePromptOpen}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Confirm the target date</DialogTitle>
              <DialogDescription>
                This project will be approved after you confirm its target date. The customer will see and receive an update explaining whether the date stayed the same or changed.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={approveWithTargetDate} className="grid gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="approval-target-date">Target date</Label>
                <Input
                  id="approval-target-date"
                  type="date"
                  value={targetDate}
                  disabled={pending}
                  onChange={(event) => setTargetDate(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Leave the existing date unchanged to confirm it, or choose a new date.
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={pending} onClick={() => setApprovalDatePromptOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending}>
                  {pending ? "Approving…" : "Approve project"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        <Dialog
          open={statusEditorOpen}
          onOpenChange={(open) => {
            setStatusEditorOpen(open)
            if (!open) setStatusChangeReason("")
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Update workflow status</DialogTitle>
              <DialogDescription>
                Choose the new status and explain why the project is moving to it. The reason will be saved to the project activity.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={saveProjectStatus} className="flex flex-col gap-4">
              <div className="grid gap-1.5">
                <Label htmlFor="admin-project-workflow-stage-modal">Workflow status</Label>
                <select
                  id="admin-project-workflow-stage-modal"
                  className="h-10 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  value={selectedWorkflowStage}
                  disabled={pending}
                  onChange={(event) => setSelectedWorkflowStage(event.target.value)}
                >
                  {workflowStageOptions.map((stage) => (
                    <option key={stage.value} value={stage.value}>{stage.label}</option>
                  ))}
                </select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="admin-project-workflow-reason">Reason for change</Label>
                <Textarea
                  id="admin-project-workflow-reason"
                  required
                  autoFocus
                  maxLength={1000}
                  rows={4}
                  value={statusChangeReason}
                  disabled={pending}
                  onChange={(event) => setStatusChangeReason(event.target.value)}
                  placeholder="Explain what changed and what the team or customer should expect next."
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={pending} onClick={() => setStatusEditorOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={pending || !statusChangeReason.trim()}>
                  {pending ? "Saving…" : "Save status"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {activeProjectTab === "workflow" && (
        <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Workflow actions</CardTitle>
                <CardDescription>
                  Complete the next project action from the left column. Project context is available alongside the workspace summary.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid gap-7">
                  <section className="flex flex-col gap-5 lg:contents">
                    <div className={`order-1 rounded-xl border p-4 lg:order-1 lg:col-start-1 ${
                      workflowStage === "needs_details"
                        ? "border-amber-200 bg-amber-50/70"
                        : "border-primary/20 bg-primary/[0.035]"
                    }`}>
                      <div className="mb-3 flex flex-wrap items-start gap-3">
                        <span className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ${
                          workflowStage === "needs_details"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-primary/10 text-primary"
                        }`}>
                          {workflowStage === "needs_details" ? (
                            <Clock3 aria-hidden="true" className="size-4" />
                          ) : (
                            <Activity aria-hidden="true" className="size-4" />
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Next action
                          </p>
                          <p className="mt-0.5 text-sm font-semibold">
                            {nextActionTitle}
                          </p>
                          <p className="mt-1 text-sm leading-5 text-muted-foreground">
                            {nextActionDescription}
                          </p>
                        </div>
                        {(workflowStage === "needs_details" || workflowStage === "payment") && (
                          <Badge
                            variant="outline"
                            className="ml-auto shrink-0 border-amber-200 bg-amber-50 text-amber-800"
                          >
                            Waiting on customer
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {workflowStage === "request_created" && (
                          <>
                            <Button
                              type="button"
                              disabled={pending}
                              onClick={promptForApproval}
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
                            onClick={promptForApproval}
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
                              : project.assigned_team
                                ? "Continue with assigned team"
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
                            onClick={() => setReviewFormOpen((open) => !open)}
                          >
                            {reviewFormOpen ? "Cancel review submission" : "Send to review"}
                          </Button>
                        )}
                        {workflowStage === "review" && (
                          <>
                            {(project.customer_review_status === "declined" || project.customer_review_status === "needs_details") && (
                              <div className="w-full rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                                <p className="font-medium">
                                  {project.customer_review_status === "needs_details" ? "Customer requested more details" : "Customer denied the submission"}
                                </p>
                                <p className="mt-1 whitespace-pre-wrap text-xs">{project.customer_review_reason}</p>
                              </div>
                            )}
                            {project.customer_review_status === "declined" ? (
                              <Button
                                type="button"
                                disabled={pending}
                                onClick={() => void changeWorkflow("in_progress")}
                              >
                                Return to in progress
                              </Button>
                            ) : project.customer_review_status === "needs_details" ? (
                              <Button
                                type="button"
                                disabled={pending}
                                onClick={() => setReviewFormOpen((open) => !open)}
                              >
                                {reviewFormOpen ? "Cancel revision" : "Upload revision"}
                              </Button>
                            ) : (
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
                          </>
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

                    {(workflowStage === "in_progress" || (workflowStage === "review" && project.customer_review_status === "needs_details")) && reviewFormOpen && (
                      <form
                        onSubmit={sendProjectToReview}
                        className="order-1 flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-4 lg:col-start-1"
                      >
                        <div>
                          <p className="text-sm font-medium">Submit materials for customer review</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Select JPG/JPEG images and MP4 videos. The customer will be able to review them, request details, approve, or deny the submission.
                          </p>
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="admin-review-files">Review files</Label>
                          <Input
                            id="admin-review-files"
                            type="file"
                            accept=".jpg,.jpeg,.mp4,image/jpeg,video/mp4"
                            multiple
                            required
                            disabled={pending}
                            onChange={(event) => setReviewFiles(Array.from(event.target.files ?? []))}
                          />
                          {reviewFiles.length > 0 && (
                            <ul className="space-y-1 text-xs text-muted-foreground">
                              {reviewFiles.map((file) => (
                                <li key={`${file.name}-${file.size}`}>{file.name}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <Button type="submit" disabled={pending || !reviewFiles.length}>
                          {pending ? `Uploading ${reviewFiles.length} file${reviewFiles.length === 1 ? "" : "s"}…` : "Upload files and send to customer"}
                        </Button>
                        {pending && (
                          <div
                            role="progressbar"
                            aria-label="Uploading review files"
                            aria-valuetext="Uploading selected review files"
                            className="h-1.5 overflow-hidden rounded-full bg-amber-100"
                          >
                            <div className="h-full w-full animate-pulse rounded-full bg-amber-500" />
                          </div>
                        )}
                      </form>
                    )}

                    {workflowStage === "review" && invoiceFormOpen && (
                      <form
                        id="admin-project-invoice"
                        onSubmit={requestProjectPayment}
                        className="order-1 flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 lg:col-start-1"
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
                            <div className="flex items-center justify-between gap-2">
                              <Label htmlFor="project-invoice-number">
                                Invoice number
                              </Label>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={pending || !canViewInvoices}
                                onClick={() =>
                                  void generateProjectInvoiceNumber()
                                }
                              >
                                Generate
                              </Button>
                            </div>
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
                            {!canViewInvoices && (
                              <p className="text-xs text-muted-foreground">
                                Invoice view access is required to check for
                                existing numbers.
                              </p>
                            )}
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
                        className="order-1 flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 lg:col-start-1"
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
                                className="h-10 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                            {selectedTeamRole?.description && (
                              <p className="text-xs text-muted-foreground">
                                {selectedTeamRole.description}
                              </p>
                            )}
                            <Button
                              type="submit"
                              disabled={pending || !selectedTeam}
                            >
                              {pending
                                ? "Assigning…"
                                : selectedTeam === project.assigned_team
                                  ? "Confirm and continue"
                                  : "Assign and continue"}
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
                        className="order-1 flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 lg:col-start-1"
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
                          disabled={pending}
                          onChange={(event) => setDetailRequest(event.target.value)}
                          placeholder="What information or files do you need?"
                        />
                        <Label htmlFor="admin-detail-attachment" className="text-xs text-muted-foreground">
                          Attach a file (optional)
                        </Label>
                        <Input
                          id="admin-detail-attachment"
                          type="file"
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
                          disabled={pending}
                          onChange={(event) =>
                            setDetailFile(event.target.files?.[0] ?? null)
                          }
                        />
                        {detailFile && (
                          <p className="truncate text-xs text-muted-foreground" title={detailFile.name}>
                            Attached: {detailFile.name}
                          </p>
                        )}
                        <Button type="submit" variant="outline" disabled={pending}>
                          {pending ? "Sending…" : "Send details request"}
                        </Button>
                      </form>
                    )}
                  </section>

                  <section className="hidden">
                    <div className="pb-1">
                      <h3 className="text-sm font-semibold">Project settings</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Adjust the delivery target, team role, or workflow status.
                      </p>
                    </div>

                    <div className="rounded-lg border bg-muted/10 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                            <CalendarDays aria-hidden="true" className="size-4 text-muted-foreground" />
                            Target date
                          </p>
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

                    <div className="rounded-lg border bg-muted/10 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                            <Users aria-hidden="true" className="size-4 text-muted-foreground" />
                            Assigned team role
                          </p>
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
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
                          {selectedTeamRole?.description && (
                            <p className="w-full text-xs text-muted-foreground">
                              {selectedTeamRole.description}
                            </p>
                          )}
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

                    <div className="rounded-lg border bg-muted/10 p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="inline-flex items-center gap-1.5 text-sm font-medium">
                            <Activity aria-hidden="true" className="size-4 text-muted-foreground" />
                            Workflow status
                          </p>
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
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

          <ProjectUpdateList
            key={`${project.id}-${project.workflow_stage ?? project.status}`}
            projectId={project.id}
            adminUserId={adminUserId}
            customerName={customer.display_name || customer.email || "Customer"}
            projectComplete={project.status === "complete" || project.workflow_stage === "finished"}
            projectCreatedAt={project.created_at ?? null}
            refreshVersion={projectUpdatesVersion}
          />

          <Card className="border-destructive/25 bg-destructive/[0.025]">
            <CardContent className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-semibold text-destructive">Danger zone</p>
                <p className="mt-1 text-sm font-medium">Delete project</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Permanently remove this project and its history. This action cannot be undone.
                </p>
              </div>
              <Button
                type="button"
                variant="destructive"
                disabled={pending}
                onClick={() => {
                  setDeleteConfirmation("")
                  setDeleteNotice("")
                  setDeleteAttachedInvoice(
                    Boolean(
                      attachedInvoice &&
                        invoiceEffectiveStatus(attachedInvoice) !== "paid",
                    ),
                  )
                  setDeleteDialogOpen(true)
                }}
              >
                <Trash2 aria-hidden="true" data-icon="inline-start" />
                Delete project
              </Button>
            </CardContent>
          </Card>
        </div>
        )}
        {activeProjectTab === "review-history" && reviewSubmissions.length > 0 && (
          <AdminReviewHistory projectId={project.id} submissions={reviewSubmissions} />
        )}
      </div>
        </section>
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
          {attachedInvoice && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
              <p className="font-medium">
                Attached invoice {attachedInvoice.invoice_number}
              </p>
              <p className="mt-1 text-xs leading-5">
                Current status: {invoiceStatusLabel(invoiceEffectiveStatus(attachedInvoice))}.
                Choose whether this invoice should be deleted with the project.
              </p>
              <label className="mt-3 flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={deleteAttachedInvoice}
                  onChange={(event) => setDeleteAttachedInvoice(event.target.checked)}
                  disabled={pending || invoiceEffectiveStatus(attachedInvoice) === "paid"}
                  className="mt-0.5"
                />
                <span>
                  Delete the attached invoice too
                  {invoiceEffectiveStatus(attachedInvoice) === "paid" && (
                    <span className="block text-xs text-amber-800">
                      Paid invoices cannot be deleted because payment history must be preserved.
                    </span>
                  )}
                </span>
              </label>
            </div>
          )}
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
  createOpen,
  setCreateOpen,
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
  createOpen: boolean
  setCreateOpen: (open: boolean) => void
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
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")

  const visibleProjects = projects.filter((project) => {
    const query = search.trim().toLowerCase()
    const projectCustomer = customers.find(
      (customer) => customer.id === project.user_id,
    )
    const customerSearchText = [
      projectCustomer?.display_name,
      projectCustomer?.company_name,
      projectCustomer?.email,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
    const matchesSearch =
      !query ||
      project.name.toLowerCase().includes(query) ||
      (project.description ?? "").toLowerCase().includes(query) ||
      customerSearchText.includes(query)
    const stage = projectWorkflowStage(project)
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active"
        ? isProjectActive(project)
        : stage === statusFilter)

    return matchesSearch && matchesStatus
  })
  const activeCount = projects.filter(isProjectActive).length
  const needsDetailsCount = projects.filter(
    (project) => projectWorkflowStage(project) === "needs_details",
  ).length
  const completedCount = projects.filter(
    (project) => projectWorkflowStage(project) === "finished",
  ).length
  const hasFilters = Boolean(search.trim()) || statusFilter !== "all"

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ProjectSummary
          title="Total projects"
          value={projects.length}
          detail="Across all customers"
          icon={<BriefcaseBusiness aria-hidden="true" className="size-4" />}
          selected={statusFilter === "all"}
          onClick={() => setStatusFilter("all")}
        />
        <ProjectSummary
          title="Active"
          value={activeCount}
          detail="Open; excludes finished and needs details"
          icon={<Activity aria-hidden="true" className="size-4" />}
          selected={statusFilter === "active"}
          onClick={() => setStatusFilter("active")}
        />
        <ProjectSummary
          title="Needs details"
          value={needsDetailsCount}
          detail="Waiting on customer"
          icon={<CircleHelp aria-hidden="true" className="size-4" />}
          selected={statusFilter === "needs_details"}
          onClick={() => setStatusFilter("needs_details")}
        />
        <ProjectSummary
          title="Completed"
          value={completedCount}
          detail="Workflow finished"
          icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
          selected={statusFilter === "finished"}
          onClick={() => setStatusFilter("finished")}
        />
      </div>

      <Card className="min-w-0">
        <CardHeader className="gap-4 border-b sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>All projects</CardTitle>
            <CardDescription className="mt-1">
              Showing {visibleProjects.length} of {projects.length} projects
            </CardDescription>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1fr)_12rem_auto]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-search">Search</Label>
              <Input
                id="project-search"
                type="search"
                placeholder="Project or customer"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-status-filter">Current status</Label>
              <select
                id="project-status-filter"
                className="h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                {workflowStageOptions.map((stage) => (
                  <option key={stage.value} value={stage.value}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </div>
            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                className="sm:col-span-2 lg:col-span-1"
                onClick={() => {
                  setSearch("")
                  setStatusFilter("all")
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-3 sm:p-5">
          {customers.length === 0 && (
            <p role="status" className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">
              Add a customer account before creating a project.
            </p>
          )}
          {visibleProjects.map((project) => {
            const linkedInvoices = invoices.filter(
              (invoice) => invoice.project_id === project.id,
            )
            const overdue = isProjectOverdue(project)
            const workflowStage = projectWorkflowStage(project)
            const needsTeamAssignment =
              workflowStage === "approved" && !project.assigned_team
            const workflowLabel = projectWorkflowLabel(project)

            return (
              <button
                key={project.id}
                type="button"
                aria-label={`Open ${project.name} workspace for ${customerName(customers, project.user_id)}`}
                onClick={() =>
                  router.push(`/admin/projects/${project.id}?from=projects`)
                }
                className="grid w-full min-w-0 gap-3 rounded-lg border border-border/70 bg-background p-4 text-left transition-all hover:border-primary/40 hover:bg-muted/20 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:grid-cols-[minmax(0,1fr)_minmax(9rem,0.55fr)_auto] lg:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold">{project.name}</p>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {customerName(customers, project.user_id)}
                  </p>
                  {(project.assigned_team || needsTeamAssignment) && (
                    <p
                      className={`mt-1 flex items-center gap-1.5 text-xs ${
                        needsTeamAssignment
                          ? "font-medium text-amber-700"
                          : "text-muted-foreground"
                      }`}
                    >
                      <Users aria-hidden="true" className="size-3 shrink-0" />
                      <span className="truncate">
                        {needsTeamAssignment
                          ? "Team assignment needed"
                          : `Team: ${project.assigned_team}`}
                      </span>
                    </p>
                  )}
                  {linkedInvoices.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {linkedInvoices.slice(0, 2).map((invoice) => {
                        const linkedStatus = invoiceEffectiveStatus(invoice)
                        const invoiceTone =
                          linkedStatus === "paid"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : linkedStatus === "overdue"
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : linkedStatus === "sent"
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-border bg-muted/30 text-muted-foreground"
                        return (
                          <Badge
                            key={invoice.id}
                            variant="outline"
                            className={`max-w-full gap-1 ${invoiceTone}`}
                          >
                            <FileText aria-hidden="true" className="size-3 shrink-0" />
                            <span className="min-w-0 truncate">
                              {invoice.invoice_number} ·{" "}
                              {invoiceStatusLabel(linkedStatus)}
                            </span>
                          </Badge>
                        )
                      })}
                      {linkedInvoices.length > 2 && (
                        <Badge variant="outline" className="text-muted-foreground">
                          +{linkedInvoices.length - 2} invoices
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex items-start gap-2 text-sm">
                  <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">
                      Target date
                    </p>
                    <p className={overdue ? "mt-0.5 font-medium text-destructive" : "mt-0.5 text-foreground"}>
                      {date(project.due_date)}
                    </p>
                    {overdue && (
                      <p className="mt-0.5 text-xs font-medium text-destructive">
                        Overdue
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex min-w-0 items-center justify-between gap-3 lg:justify-end">
                  <Badge className={projectStatusClasses[project.status] ?? "border-slate-200 bg-slate-50 text-slate-700"}>
                    {workflowLabel}
                  </Badge>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
                    Open workspace
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </span>
                </div>
              </button>
            )
          })}

          {projects.length === 0 && (
            <Empty text="No projects yet. Use New project to create the first customer project." />
          )}
          {projects.length > 0 && visibleProjects.length === 0 && (
            <Empty text="No projects match these filters. Try changing the search or status." />
          )}
        </CardContent>
      </Card>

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
  icon,
  selected,
  onClick,
}: {
  title: string
  value: number
  detail: string
  icon: React.ReactNode
  selected: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`w-full rounded-xl border p-4 text-left shadow-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        selected
          ? "border-primary/40 bg-primary/[0.035] ring-1 ring-primary/15"
          : "border-border bg-background hover:border-primary/25 hover:bg-muted/20"
      }`}
    >
      <span className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
      </span>
      <span className="mt-2 block text-2xl font-semibold tracking-tight">{value}</span>
      <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
    </button>
  )
}

function InvoicesView({
  customers,
  projects,
  invoices,
  createInvoice,
  editInvoice,
  canCreateInvoice,
  canEditInvoice,
  canDeleteInvoice,
  canAssignProjects,
  canViewProjects,
  canViewInvoices,
  generateInvoiceNumber,
  invoiceCustomer,
  setInvoiceCustomer,
  invoiceProject,
  setInvoiceProject,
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
  editInvoice: (id: string, fields: InvoiceEditFields) => Promise<boolean>
  canCreateInvoice: boolean
  canEditInvoice: boolean
  canDeleteInvoice: boolean
  canAssignProjects: boolean
  canViewProjects: boolean
  canViewInvoices: boolean
  generateInvoiceNumber: () => Promise<boolean>
  invoiceCustomer: string
  setInvoiceCustomer: (value: string) => void
  invoiceProject: string
  setInvoiceProject: (value: string) => void
  invoiceNumber: string
  setInvoiceNumber: (value: string) => void
  invoiceDescription: string
  setInvoiceDescription: (value: string) => void
  invoiceAmount: string
  setInvoiceAmount: (value: string) => void
  invoiceDueDate: string
  setInvoiceDueDate: (value: string) => void
  updateStatus: (id: string, status: string) => Promise<boolean>
  remove: (id: string) => void
  pending: boolean
}) {
  const router = useRouter()
  const [createOpen, setCreateOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null)
  const [invoiceDialog, setInvoiceDialog] = useState<"details" | "edit" | null>(null)
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    invoiceId: string
    status: string
  } | null>(null)
  const [editCustomerId, setEditCustomerId] = useState("")
  const [editProjectId, setEditProjectId] = useState("")
  const [editInvoiceNumber, setEditInvoiceNumber] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editAmount, setEditAmount] = useState("")
  const [editDueDate, setEditDueDate] = useState("")
  const [paymentLinkInvoice, setPaymentLinkInvoice] =
    useState<ManagedInvoice | null>(null)
  const [paymentLinkAmount, setPaymentLinkAmount] = useState("")
  const [paymentLinkUrl, setPaymentLinkUrl] = useState("")
  const [paymentLinkPending, setPaymentLinkPending] = useState(false)
  const setPaymentNotice = useStatusNotice()

  const invoiceCount = (status: string) =>
    invoices.filter((invoice) => invoiceEffectiveStatus(invoice) === status).length
  const outstandingCents = invoices
    .filter(
      (invoice) =>
        ["sent", "overdue"].includes(invoiceEffectiveStatus(invoice)),
    )
    .reduce((total, invoice) => total + invoiceRemainingCents(invoice), 0)
  const searchQuery = search.trim().toLowerCase()
  const visibleInvoices = invoices.filter((invoice) => {
    const invoiceCustomer = customers.find(
      (customer) => customer.id === invoice.user_id,
    )
    const linkedProject = projects.find(
      (project) => project.id === invoice.project_id,
    )
    const searchableText = [
      invoice.invoice_number,
      invoice.description,
      invoiceCustomer?.display_name,
      invoiceCustomer?.company_name,
      invoiceCustomer?.email,
      linkedProject?.name,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()

    return (
      (!searchQuery || searchableText.includes(searchQuery)) &&
      (statusFilter === "all" ||
        invoiceEffectiveStatus(invoice) === statusFilter)
    )
  })
  const hasFilters = Boolean(searchQuery) || statusFilter !== "all"
  const activeInvoice = invoices.find(
    (invoice) => invoice.id === activeInvoiceId,
  )
  const statusChangeInvoice = pendingStatusChange
    ? invoices.find((invoice) => invoice.id === pendingStatusChange.invoiceId)
    : undefined
  const activeInvoiceCustomer = activeInvoice
    ? customers.find((customer) => customer.id === activeInvoice.user_id)
    : undefined
  const activeInvoiceProject = activeInvoice
    ? projects.find((project) => project.id === activeInvoice.project_id)
    : undefined
  const customerProjects = projects.filter(
    (project) => project.user_id === invoiceCustomer,
  )
  const editableProjects = projects.filter((project) => {
    return project.user_id === editCustomerId
  })
  const selectedCustomerProjectCount = projects.filter(
    (project) => project.user_id === editCustomerId,
  ).length

  function openInvoiceDetails(invoice: ManagedInvoice) {
    setActiveInvoiceId(invoice.id)
    setInvoiceDialog("details")
  }

  function openInvoiceEdit(invoice: ManagedInvoice) {
    setActiveInvoiceId(invoice.id)
    setEditCustomerId(invoice.user_id)
    setEditProjectId(invoice.project_id ?? "")
    setEditInvoiceNumber(invoice.invoice_number)
    setEditDescription(invoice.description)
    setEditAmount((invoice.amount_cents / 100).toFixed(2))
    setEditDueDate(invoice.due_date ?? "")
    setInvoiceDialog("edit")
  }

  function closeInvoiceDialog() {
    setInvoiceDialog(null)
    setActiveInvoiceId(null)
  }

  async function saveInvoiceEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeInvoice) return

    const saved = await editInvoice(activeInvoice.id, {
      userId: editCustomerId,
      projectId: editProjectId || null,
      invoiceNumber: editInvoiceNumber,
      description: editDescription,
      amountCents: Math.round(Number(editAmount) * 100),
      dueDate: editDueDate || null,
    })
    if (saved) closeInvoiceDialog()
  }

  function openPaymentLink(invoice: ManagedInvoice) {
    setPaymentLinkInvoice(invoice)
    setPaymentLinkAmount((invoiceRemainingCents(invoice) / 100).toFixed(2))
    setPaymentLinkUrl("")
  }

  async function createPaymentLink(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    if (!paymentLinkInvoice) return

    const amountCents = Math.round(Number(paymentLinkAmount) * 100)
    if (
      !Number.isSafeInteger(amountCents) ||
      amountCents < 50 ||
      amountCents > invoiceRemainingCents(paymentLinkInvoice)
    ) {
      setPaymentNotice(
        "Enter at least $0.50 and no more than the remaining invoice balance.",
      )
      return
    }

    setPaymentLinkPending(true)
    try {
      const response = await fetch(
        `/api/invoices/${paymentLinkInvoice.id}/checkout`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountCents }),
        },
      )
      const result = (await response.json().catch(() => null)) as {
        url?: unknown
        error?: unknown
        paymentConfirmed?: unknown
        paymentPending?: unknown
      } | null
      if (result?.paymentPending === true) router.refresh()
      if (response.ok && result?.paymentConfirmed === true) {
        setPaymentLinkInvoice(null)
        setPaymentLinkUrl("")
        setPaymentNotice("The previous payment is confirmed. Refreshing the invoice balance.")
        router.refresh()
        return
      }
      if (!response.ok || typeof result?.url !== "string") {
        setPaymentNotice(
          typeof result?.error === "string"
            ? result.error
            : "Unable to create the payment link. Try again.",
        )
        return
      }

      setPaymentLinkUrl(result.url)
      setPaymentNotice("Stripe payment link created.")
    } catch {
      setPaymentNotice("Unable to connect to Stripe. Try again.")
    } finally {
      setPaymentLinkPending(false)
    }
  }

  async function copyPaymentLink() {
    if (!paymentLinkUrl) return
    try {
      await navigator.clipboard.writeText(paymentLinkUrl)
      setPaymentNotice("Payment link copied.")
    } catch {
      setPaymentNotice("Couldn’t copy the payment link. Select and copy it manually.")
    }
  }

  function handleCreateOpenChange(open: boolean) {
    setCreateOpen(open)
    if (open) return

    setInvoiceCustomer("")
    setInvoiceProject("")
    setInvoiceNumber("")
    setInvoiceDescription("")
    setInvoiceAmount("")
    setInvoiceDueDate("")
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <InvoiceSummary
          title="Total invoices"
          value={String(invoices.length)}
          detail="All recorded invoices"
          icon={<FileText aria-hidden="true" className="size-4" />}
          selected={statusFilter === "all"}
          onClick={() => setStatusFilter("all")}
        />
        <InvoiceSummary
          title="Draft"
          value={String(invoiceCount("draft"))}
          detail="Not yet sent"
          icon={<FileText aria-hidden="true" className="size-4" />}
          selected={statusFilter === "draft"}
          onClick={() => setStatusFilter("draft")}
        />
        <InvoiceSummary
          title="Sent"
          value={String(invoiceCount("sent"))}
          detail="Awaiting payment status update"
          icon={<CreditCard aria-hidden="true" className="size-4" />}
          selected={statusFilter === "sent"}
          onClick={() => setStatusFilter("sent")}
        />
        <InvoiceSummary
          title="Marked paid"
          value={String(invoiceCount("paid"))}
          detail="Invoices with paid status"
          icon={<CheckCircle2 aria-hidden="true" className="size-4" />}
          selected={statusFilter === "paid"}
          onClick={() => setStatusFilter("paid")}
        />
        <InvoiceSummary
          title="Overdue"
          value={String(invoiceCount("overdue"))}
          detail="Invoices marked overdue"
          icon={<Clock3 aria-hidden="true" className="size-4" />}
          selected={statusFilter === "overdue"}
          onClick={() => setStatusFilter("overdue")}
        />
        <InvoiceSummary
          title="Open invoice amount"
          value={currency.format(outstandingCents / 100)}
          detail="Sent + overdue statuses; no payment ledger"
          icon={<CreditCard aria-hidden="true" className="size-4" />}
        />
      </div>

      <Dialog open={createOpen} onOpenChange={handleCreateOpenChange}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New invoice</DialogTitle>
            <DialogDescription>
              Create an invoice for a customer and optionally link it to a project.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (event) => {
              const created = await createInvoice(event)
              if (created) handleCreateOpenChange(false)
            }}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-owner">Customer</Label>
              <CustomerSelect
                id="invoice-owner"
                customers={customers}
                value={invoiceCustomer}
                onChange={(value) => {
                  setInvoiceCustomer(value)
                  setInvoiceProject("")
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="invoice-project">Project (optional)</Label>
              <select
                id="invoice-project"
                className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                value={invoiceProject}
                disabled={
                  !invoiceCustomer ||
                  !canViewProjects ||
                  customerProjects.length === 0
                }
                onChange={(event) => setInvoiceProject(event.target.value)}
              >
                <option value="">No associated project</option>
                {customerProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
              {!invoiceCustomer ? (
                <p className="text-xs text-muted-foreground">
                  Choose a customer first to load their projects.
                </p>
              ) : !canViewProjects ? (
                <p className="text-xs text-muted-foreground">
                  Project access is required to view or assign projects.
                </p>
              ) : customerProjects.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  This customer has no available projects. You can still create
                  the invoice without a project.
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="invoice-number">Invoice number</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pending || !canViewInvoices}
                  onClick={() => void generateInvoiceNumber()}
                >
                  Generate
                </Button>
              </div>
              <Input
                id="invoice-number"
                maxLength={40}
                required
                value={invoiceNumber}
                disabled={pending}
                onChange={(event) => setInvoiceNumber(event.target.value)}
              />
              {!canViewInvoices && (
                <p className="text-xs text-muted-foreground">
                  Invoice view access is required to check for existing numbers.
                </p>
              )}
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
                onClick={() => handleCreateOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  pending || customers.length === 0 || !canCreateInvoice
                }
              >
                {pending ? "Creating…" : "Add invoice"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Card className="min-w-0">
        <CardHeader className="gap-4 border-b">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div>
              <CardTitle>Invoice register</CardTitle>
              <CardDescription className="mt-1">
                Showing {visibleInvoices.length} of {invoices.length} invoices.
                Amounts and statuses reflect the invoice records in the system.
              </CardDescription>
            </div>
            {canCreateInvoice && (
              <Button
                type="button"
                disabled={customers.length === 0}
                onClick={() => handleCreateOpenChange(true)}
              >
                <Plus aria-hidden="true" data-icon="inline-start" />
                New invoice
              </Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-[minmax(12rem,1fr)_12rem_auto]">
            <div className="grid gap-1.5">
              <Label htmlFor="invoice-search">Search</Label>
              <Input
                id="invoice-search"
                type="search"
                placeholder="Invoice, customer, or project"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="invoice-status-filter">Status</Label>
              <select
                id="invoice-status-filter"
                className="h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">All statuses</option>
                {invoiceStates.map((state) => (
                  <option key={state} value={state}>
                    {invoiceStatusLabel(state)}
                  </option>
                ))}
              </select>
            </div>
            {hasFilters && (
              <Button
                type="button"
                variant="ghost"
                className="self-end"
                onClick={() => {
                  setSearch("")
                  setStatusFilter("all")
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-3 sm:p-5">
          {customers.length === 0 && (
            <p
              role="status"
              className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground"
            >
              Add a customer account before creating an invoice.
            </p>
          )}

          {visibleInvoices.map((invoice) => {
            const linkedProject = projects.find(
              (project) => project.id === invoice.project_id,
            )
            const effectiveStatus = invoiceEffectiveStatus(invoice)
            const availableTransitions = (
              invoiceStatusTransitions[effectiveStatus] ?? []
            ).filter(
              (status) =>
                (status !== "paid" ||
                  (invoice.amount_paid_cents ?? 0) === 0 ||
                  invoiceRemainingCents(invoice) === 0) &&
                (status !== "cancelled" ||
                  (invoice.amount_paid_cents ?? 0) === 0),
            )
            const canEditThisInvoice =
              canEditInvoice &&
              ["draft", "sent", "overdue"].includes(effectiveStatus)
            const canAssignThisProject =
              canAssignProjects &&
              !["paid", "cancelled"].includes(effectiveStatus)
            const canCreatePaymentLink =
              canEditInvoice &&
              ["sent", "overdue"].includes(effectiveStatus) &&
              invoiceRemainingCents(invoice) >= 50
            const issueDate = invoice.created_at
              ? new Date(invoice.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "—"

            return (
              <div
                key={invoice.id}
                className="grid min-w-0 gap-4 rounded-lg border border-border/70 bg-background p-4 transition-colors hover:border-primary/30 xl:grid-cols-[minmax(0,1.3fr)_minmax(20rem,1fr)_auto] xl:items-center"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">
                      {invoice.invoice_number}
                    </p>
                    <Badge
                      variant="outline"
                      className={
                        invoiceStatusClasses[effectiveStatus] ??
                        "border-slate-200 bg-slate-50 text-slate-700"
                      }
                    >
                      {invoiceStatusLabel(effectiveStatus)}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {customerName(customers, invoice.user_id)}
                  </p>
                  <p className="mt-1 break-words text-sm">
                    {invoice.description || "Professional services"}
                  </p>
                  <p className="mt-1 truncate text-xs text-muted-foreground">
                    Project:{" "}
                    {linkedProject ? (
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() =>
                          router.push(
                            `/admin/projects/${linkedProject.id}?from=invoices`,
                          )
                        }
                      >
                        {linkedProject.name}
                      </button>
                    ) : invoice.project_id ? (
                      "Project unavailable"
                    ) : (
                      "No project assigned"
                    )}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-xs text-muted-foreground">Created</dt>
                    <dd className="mt-1 font-medium">{issueDate}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Due</dt>
                    <dd className="mt-1 font-medium">
                      {date(invoice.due_date)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Amount</dt>
                    <dd className="mt-1 font-semibold">
                      {currency.format(invoice.amount_cents / 100)}
                    </dd>
                    <dd className="mt-1 text-xs text-muted-foreground">
                      {currency.format(invoiceRemainingCents(invoice) / 100)} due
                    </dd>
                  </div>
                </dl>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      aria-label={`Actions for invoice ${invoice.invoice_number}`}
                      variant="outline"
                      size="icon"
                      disabled={pending}
                    >
                      <MoreHorizontal aria-hidden="true" className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onSelect={() => openInvoiceDetails(invoice)}
                    >
                      <Eye aria-hidden="true" />
                      View details
                    </DropdownMenuItem>
                    {canEditThisInvoice && (
                      <DropdownMenuItem
                        onSelect={() => openInvoiceEdit(invoice)}
                      >
                        <Pencil aria-hidden="true" />
                        Edit invoice
                      </DropdownMenuItem>
                    )}
                    {canAssignThisProject && (
                      <DropdownMenuItem
                        onSelect={() => openInvoiceEdit(invoice)}
                      >
                        <Link2 aria-hidden="true" />
                        {invoice.project_id ? "Change project" : "Assign project"}
                      </DropdownMenuItem>
                    )}
                    {canCreatePaymentLink && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onSelect={() => openPaymentLink(invoice)}
                        >
                          <CreditCard aria-hidden="true" />
                          Create payment link
                        </DropdownMenuItem>
                      </>
                    )}
                    {availableTransitions.length > 0 && canEditInvoice && (
                      <>
                        <DropdownMenuSeparator />
                        {availableTransitions.map((status) => (
                          <DropdownMenuItem
                            key={status}
                            onSelect={() =>
                              setPendingStatusChange({
                                invoiceId: invoice.id,
                                status,
                              })
                            }
                            className={
                              status === "cancelled"
                                ? "text-destructive focus:text-destructive"
                                : ""
                            }
                          >
                            {status === "cancelled" ? (
                              <X aria-hidden="true" />
                            ) : status === "paid" ? (
                              <CheckCircle2 aria-hidden="true" />
                            ) : (
                              <Send aria-hidden="true" />
                            )}
                            {status === "cancelled"
                              ? "Cancel invoice"
                              : `Mark as ${invoiceStatusLabel(status).toLowerCase()}`}
                          </DropdownMenuItem>
                        ))}
                      </>
                    )}
                    {canDeleteInvoice &&
                      effectiveStatus !== "paid" &&
                      (invoice.amount_paid_cents ?? 0) === 0 && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onSelect={() => remove(invoice.id)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 aria-hidden="true" />
                          Delete invoice
                        </DropdownMenuItem>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )
          })}

          {invoices.length === 0 && (
            <Empty text="No invoices yet. Create one to start tracking billing." />
          )}
          {invoices.length > 0 && visibleInvoices.length === 0 && (
            <Empty text="No invoices match these filters. Try another search or status." />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(pendingStatusChange && statusChangeInvoice)}
        onOpenChange={(open) => {
          if (!open) setPendingStatusChange(null)
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingStatusChange?.status === "paid"
                ? "Mark invoice as paid?"
                : pendingStatusChange?.status === "cancelled"
                  ? "Cancel invoice?"
                  : "Mark invoice as sent?"}
            </DialogTitle>
            <DialogDescription>
              {pendingStatusChange?.status === "paid"
                ? "Confirm that the full invoice amount was received outside Stripe. Stripe payments update this status automatically after webhook confirmation."
                : pendingStatusChange?.status === "cancelled"
                  ? "This will cancel the invoice. The current workflow does not provide a restore action."
                  : "This marks the invoice as sent in the system. It does not email the customer."}
            </DialogDescription>
          </DialogHeader>
          {statusChangeInvoice && (
            <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
              {statusChangeInvoice.invoice_number} ·{" "}
              {currency.format(statusChangeInvoice.amount_cents / 100)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setPendingStatusChange(null)}
            >
              Keep current status
            </Button>
            <Button
              type="button"
              variant={pendingStatusChange?.status === "cancelled" ? "destructive" : "default"}
              disabled={pending || !statusChangeInvoice || !pendingStatusChange}
              onClick={async () => {
                if (!pendingStatusChange) return
                const changed = await updateStatus(
                  pendingStatusChange.invoiceId,
                  pendingStatusChange.status,
                )
                if (changed) setPendingStatusChange(null)
              }}
            >
              {pendingStatusChange?.status === "paid"
                ? "Confirm paid status"
                : pendingStatusChange?.status === "cancelled"
                  ? "Cancel invoice"
                  : "Mark as sent"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(paymentLinkInvoice)}
        onOpenChange={(open) => {
          if (!open && !paymentLinkPending) {
            setPaymentLinkInvoice(null)
            setPaymentLinkUrl("")
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {paymentLinkUrl ? "Payment link ready" : "Create payment link"}
            </DialogTitle>
            <DialogDescription>
              {paymentLinkInvoice
                ? `${paymentLinkInvoice.invoice_number} · remaining balance ${currency.format(invoiceRemainingCents(paymentLinkInvoice) / 100)}. Customers can pay in separate card transactions.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {paymentLinkInvoice && (
            <form
              onSubmit={createPaymentLink}
              className="flex flex-col gap-4"
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="admin-payment-amount">
                  Payment amount (USD)
                </Label>
                <Input
                  id="admin-payment-amount"
                  type="number"
                  min="0.50"
                  max={invoiceRemainingCents(paymentLinkInvoice) / 100}
                  step="0.01"
                  required
                  value={paymentLinkAmount}
                  disabled={paymentLinkPending || Boolean(paymentLinkUrl)}
                  onChange={(event) =>
                    setPaymentLinkAmount(event.target.value)
                  }
                />
              </div>
              {paymentLinkUrl && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="admin-payment-link">Stripe Checkout URL</Label>
                  <Input
                    id="admin-payment-link"
                    readOnly
                    value={paymentLinkUrl}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <p className="text-xs text-muted-foreground">
                    This secure link expires in 24 hours.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={paymentLinkPending}
                  onClick={() => {
                    setPaymentLinkInvoice(null)
                    setPaymentLinkUrl("")
                  }}
                >
                  Close
                </Button>
                {paymentLinkUrl ? (
                  <>
                    <a
                      href={paymentLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
                    >
                      Open link
                    </a>
                    <Button type="button" onClick={() => void copyPaymentLink()}>
                      Copy link
                    </Button>
                  </>
                ) : (
                  <Button type="submit" disabled={paymentLinkPending}>
                    {paymentLinkPending
                      ? "Creating secure link…"
                      : "Create payment link"}
                  </Button>
                )}
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(invoiceDialog && activeInvoice)}
        onOpenChange={(open) => {
          if (!open) closeInvoiceDialog()
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {activeInvoice && invoiceDialog === "details" && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle>{activeInvoice.invoice_number}</DialogTitle>
                  <Badge
                    variant="outline"
                    className={
                      invoiceStatusClasses[
                        invoiceEffectiveStatus(activeInvoice)
                      ] ?? "border-slate-200 bg-slate-50 text-slate-700"
                    }
                  >
                    {invoiceStatusLabel(invoiceEffectiveStatus(activeInvoice))}
                  </Badge>
                </div>
                <DialogDescription>
                  Invoice details available from the current billing records.
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <section className="rounded-lg border p-4">
                  <h3 className="text-sm font-semibold">Invoice information</h3>
                  <p className="mt-2 break-words text-sm">
                    {activeInvoice.description || "No description"}
                  </p>
                  <dl className="mt-3 space-y-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Created</dt>
                      <dd className="text-right font-medium">
                        {activeInvoice.created_at
                          ? projectTimestamp(activeInvoice.created_at)
                          : "Not available"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Due date</dt>
                      <dd className="text-right font-medium">
                        {date(activeInvoice.due_date)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Last updated</dt>
                      <dd className="text-right font-medium">
                        {activeInvoice.updated_at
                          ? projectTimestamp(activeInvoice.updated_at)
                          : "Not available"}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className="rounded-lg border p-4">
                  <h3 className="text-sm font-semibold">Customer</h3>
                  <p className="mt-3 text-sm font-medium">
                    {activeInvoiceCustomer?.display_name ||
                      activeInvoiceCustomer?.email ||
                      "Customer unavailable"}
                  </p>
                  {activeInvoiceCustomer?.company_name && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {activeInvoiceCustomer.company_name}
                    </p>
                  )}
                  {activeInvoiceCustomer?.email && (
                    <p className="mt-1 break-all text-sm text-muted-foreground">
                      {activeInvoiceCustomer.email}
                    </p>
                  )}
                </section>

                <section className="rounded-lg border p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold">Project</h3>
                      {activeInvoiceProject ? (
                        <>
                          <button
                            type="button"
                            className="mt-2 break-words text-left text-sm font-medium text-primary hover:underline"
                            onClick={() =>
                              router.push(
                                `/admin/projects/${activeInvoiceProject.id}?from=invoices`,
                              )
                            }
                          >
                            {activeInvoiceProject.name}
                          </button>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {projectWorkflowLabel(activeInvoiceProject)}
                          </p>
                        </>
                      ) : (
                        <p className="mt-2 text-sm text-muted-foreground">
                          {activeInvoice.project_id
                            ? "Project unavailable"
                            : "No project assigned"}
                        </p>
                      )}
                    </div>
                  </div>
                  {canAssignProjects &&
                    !["paid", "cancelled"].includes(
                      invoiceEffectiveStatus(activeInvoice),
                    ) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="mt-3"
                        onClick={() => openInvoiceEdit(activeInvoice)}
                      >
                        {activeInvoice.project_id ? "Change project" : "Assign project"}
                      </Button>
                    )}
                </section>

                <section className="rounded-lg border p-4">
                  <h3 className="text-sm font-semibold">Financial information</h3>
                  <dl className="mt-3 space-y-3 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Invoice total</dt>
                      <dd className="font-semibold">
                        {currency.format(activeInvoice.amount_cents / 100)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Amount paid</dt>
                      <dd className="font-medium">
                        {currency.format(
                          (activeInvoice.amount_paid_cents ?? 0) / 100,
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">Remaining balance</dt>
                      <dd className="font-medium">
                        {currency.format(
                          invoiceRemainingCents(activeInvoice) / 100,
                        )}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-4 border-t pt-3">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Stripe payment history
                    </h4>
                    {activeInvoice.payments?.length ? (
                      <ul className="mt-2 space-y-2 text-sm">
                        {activeInvoice.payments.map((payment) => (
                          <li
                            key={payment.id}
                            className="flex justify-between gap-3"
                          >
                            <span className="text-muted-foreground">
                              {projectTimestamp(payment.paid_at)}
                            </span>
                            <span className="font-medium">
                              {currency.format(payment.amount_cents / 100)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        No Stripe payments recorded.
                      </p>
                    )}
                  </div>
                </section>

                <section className="rounded-lg border p-4 sm:col-span-2">
                  <h3 className="text-sm font-semibold">Activity</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Created{" "}
                    {activeInvoice.created_at
                      ? projectTimestamp(activeInvoice.created_at)
                      : "date unavailable"}
                    {activeInvoice.updated_at
                      ? ` · Last updated ${projectTimestamp(activeInvoice.updated_at)}`
                      : ""}
                  </p>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    No invoice-specific change log or staff attribution is
                    available from the current data.
                  </p>
                </section>
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                {canEditInvoice &&
                  ["draft", "sent", "overdue"].includes(
                    invoiceEffectiveStatus(activeInvoice),
                  ) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openInvoiceEdit(activeInvoice)}
                    >
                      <Pencil aria-hidden="true" data-icon="inline-start" />
                      Edit invoice
                    </Button>
                  )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={closeInvoiceDialog}
                >
                  Close
                </Button>
              </div>
            </>
          )}

          {activeInvoice && invoiceDialog === "edit" && (
            <>
              <DialogHeader>
                <DialogTitle>Edit {activeInvoice.invoice_number}</DialogTitle>
                <DialogDescription>
                  Update invoice fields. Paid and cancelled invoices are
                  read-only.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={saveInvoiceEdit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="edit-invoice-customer">Customer</Label>
                    <CustomerSelect
                      id="edit-invoice-customer"
                      customers={customers}
                      value={editCustomerId}
                      fallbackOption={
                        activeInvoiceCustomer
                          ? undefined
                          : {
                              value: activeInvoice.user_id,
                              label: "Current customer",
                            }
                      }
                      disabled={
                        !activeInvoiceCustomer ||
                        (Boolean(activeInvoice.project_id) &&
                          !canAssignProjects)
                      }
                      onChange={(value) => {
                        setEditCustomerId(value)
                        setEditProjectId("")
                      }}
                    />
                    {Boolean(activeInvoice.project_id) &&
                      !canAssignProjects && (
                        <p className="text-xs text-muted-foreground">
                          Project access is required to change this invoice&apos;s
                          customer.
                        </p>
                      )}
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="edit-invoice-number">Invoice number</Label>
                    <Input
                      id="edit-invoice-number"
                      maxLength={40}
                      required
                      value={editInvoiceNumber}
                      disabled={pending}
                      onChange={(event) =>
                        setEditInvoiceNumber(event.target.value)
                      }
                    />
                  </div>
                </div>
                {canAssignProjects && (
                  <div className="grid gap-2">
                    <Label htmlFor="edit-invoice-project">Project</Label>
                    <select
                      id="edit-invoice-project"
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                      value={editProjectId}
                      disabled={pending || !editCustomerId || editableProjects.length === 0}
                      onChange={(event) => setEditProjectId(event.target.value)}
                    >
                      <option value="">No project assigned</option>
                      {editableProjects.map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-muted-foreground">
                      {!editCustomerId
                        ? "Choose a customer to see available projects."
                        : selectedCustomerProjectCount === 0
                          ? "This customer has no available projects."
                          : "Only projects belonging to the selected customer are shown."}
                    </p>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="edit-invoice-amount">Amount (USD)</Label>
                    <Input
                      id="edit-invoice-amount"
                      type="number"
                      min="0"
                      max="10000000"
                      step="0.01"
                      required
                      value={editAmount}
                      disabled={pending}
                      onChange={(event) => setEditAmount(event.target.value)}
                    />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="edit-invoice-due-date">Due date</Label>
                    <Input
                      id="edit-invoice-due-date"
                      type="date"
                      value={editDueDate}
                      disabled={pending}
                      onChange={(event) => setEditDueDate(event.target.value)}
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="edit-invoice-description">Description</Label>
                  <Textarea
                    id="edit-invoice-description"
                    maxLength={1000}
                    rows={3}
                    value={editDescription}
                    disabled={pending}
                    onChange={(event) => setEditDescription(event.target.value)}
                  />
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  Created{" "}
                  {activeInvoice.created_at
                    ? projectTimestamp(activeInvoice.created_at)
                    : "date unavailable"}
                  . No separate editable issue-date field exists.
                </p>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={closeInvoiceDialog}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={pending || !canEditInvoice}>
                    {pending ? "Saving…" : "Save changes"}
                  </Button>
                </div>
              </form>
            </>
          )}

        </DialogContent>
      </Dialog>
    </div>
  )
}

function InvoiceSummary({
  title,
  value,
  detail,
  icon,
  selected = false,
  onClick,
}: {
  title: string
  value: string
  detail: string
  icon: React.ReactNode
  selected?: boolean
  onClick?: () => void
}) {
  const className = `w-full rounded-xl border p-4 text-left shadow-sm ${
    onClick
      ? "transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      : ""
  } ${
    selected
      ? "border-primary/40 bg-primary/[0.035] ring-1 ring-primary/15"
      : "border-border bg-background"
  }`
  const content = (
    <>
      <span className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </span>
      </span>
      <span className="mt-2 block text-2xl font-semibold tracking-tight">
        {value}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
    </>
  )

  return onClick ? (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`${className} text-left hover:border-primary/25 hover:bg-muted/20`}
    >
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  )
}

function CustomerSelect({
  id,
  customers,
  value,
  onChange,
  disabled = false,
  fallbackOption,
}: {
  id: string
  customers: Customer[]
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  fallbackOption?: { value: string; label: string }
}) {
  return (
    <select
      id={id}
      required
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-md border bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
    >
      <option value="">Choose a customer</option>
      {fallbackOption &&
        !customers.some((customer) => customer.id === fallbackOption.value) && (
          <option value={fallbackOption.value}>{fallbackOption.label}</option>
        )}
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
  const reviewDeclined =
    project.workflow_stage === "review" &&
    project.customer_review_status === "declined"
  const reviewApproved =
    project.workflow_stage === "review" &&
    project.customer_review_status === "approved"
  const stageIcons = [
    FileText,
    CircleHelp,
    CheckCircle2,
    Users,
    Wrench,
    Eye,
    CreditCard,
    CheckCircle2,
  ]
  const stageDescriptions: Record<string, string> = {
    "Request created": "Customer request received",
    "Needs more details": "Waiting on customer",
    Approved: "Ready for assignment",
    "Team assigned": "Delivery team selected",
    "In progress / making": "Work is underway",
    "Review materials": "Customer review",
    "Make payment": "Payment requested",
    Finished: "Delivery complete",
  }

  return (
    <div className="space-y-5">
      {reviewDeclined && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-900">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-red-700" />
          <div>
            <p className="text-sm font-semibold">Review halted</p>
            <p className="mt-1 text-sm leading-5 text-red-800">
              The team is reviewing the customer&apos;s requested changes before resubmitting materials.
            </p>
          </div>
        </div>
      )}
      {reviewApproved && (
        <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-900">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-emerald-700" />
          <div>
            <p className="text-sm font-semibold">Customer approved the review materials</p>
            <p className="mt-1 text-sm leading-5 text-emerald-800">
              The approved materials are ready for the next step. You can request payment below.
            </p>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Current stage
          </p>
          <p className="mt-1 text-base font-semibold">{stages[currentStage]}</p>
        </div>
        <Badge
          variant="outline"
          className={`shrink-0 ${
            reviewDeclined
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-primary/20 bg-primary/5 text-primary"
          }`}
        >
          Step {currentStage + 1} of {stages.length}
        </Badge>
      </div>
      <ol
        aria-label={`Project stage ${currentStage + 1} of ${stages.length}`}
        className={`space-y-3 md:grid md:min-w-[760px] md:gap-2 md:space-y-0 lg:min-w-0 ${
          stages.length === 8 ? "md:grid-cols-8" : "md:grid-cols-7"
        }`}
      >
        {stages.map((stage, index) => {
          const Icon = stageIcons[index] ?? Activity
          const completed = index < currentStage
          const current = index === currentStage
          return (
            <li
              key={stage}
              aria-current={current ? "step" : undefined}
              className="relative flex min-w-0 items-center gap-3 md:flex-col md:items-stretch md:gap-2"
            >
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute left-[13px] top-7 h-[calc(100%+0.75rem)] w-px md:left-0 md:top-[13px] md:h-px md:w-1/2 ${
                    index <= currentStage ? "bg-primary" : "bg-border"
                  }`}
                />
              )}
              {index < stages.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`hidden md:block md:absolute md:left-1/2 md:right-0 md:top-[13px] md:h-px ${
                    index < currentStage ? "bg-primary" : "bg-border"
                  }`}
                />
              )}
              <span
                className={`relative z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-full border transition-colors md:mx-auto md:size-8 ${
                  completed
                    ? "border-primary bg-primary text-primary-foreground"
                    : current
                      ? reviewDeclined
                        ? "border-red-500 bg-red-50 text-red-700 ring-4 ring-red-100"
                        : "border-primary bg-background text-primary ring-4 ring-primary/10"
                      : "border-border bg-background text-muted-foreground"
                }`}
              >
                {completed ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : current && reviewDeclined ? (
                  <CircleAlert aria-hidden="true" className="size-4" />
                ) : (
                  <Icon aria-hidden="true" className="size-4" />
                )}
              </span>
              <span className="min-w-0 md:text-center">
                <span
                  className={`block text-sm leading-tight ${
                    current
                      ? reviewDeclined
                        ? "font-semibold text-red-700"
                        : "font-semibold text-foreground"
                      : completed
                        ? "font-medium text-foreground"
                        : "text-muted-foreground"
                  }`}
                >
                  {stage}
                </span>
                <span className="mt-1 hidden text-[11px] leading-tight text-muted-foreground md:block">
                  {stageDescriptions[stage]}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function AdminReviewHistory({
  projectId,
  submissions,
}: {
  projectId: string
  submissions: PortalReviewSubmission[]
}) {
  const [fileUrls, setFileUrls] = useState<Record<string, string>>({})
  const [responseId, setResponseId] = useState<string | null>(null)
  const [responseText, setResponseText] = useState("")
  const [responsePending, setResponsePending] = useState(false)
  const router = useRouter()
  const setNotice = useStatusNotice()

  useEffect(() => {
    let active = true
    const files = submissions.flatMap((submission) => submission.project_review_files)
    void Promise.all(
      files.map(async (file) => {
        const { data } = await createClient()
          .storage
          .from("project-attachments")
          .createSignedUrl(file.storage_path, 3600)
        return data?.signedUrl ? [file.id, data.signedUrl] as const : null
      }),
    ).then((entries) => {
      if (active) {
        setFileUrls(Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => Boolean(entry))))
      }
    })
    return () => {
      active = false
    }
  }, [submissions])

  async function respondToRequest(submissionId: string) {
    if (!responseText.trim()) return
    setResponsePending(true)
    try {
      const response = await fetch(
        `/api/admin/projects/${projectId}/review-submissions/${submissionId}/response`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: responseText.trim() }),
        },
      )
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "The response could not be sent.")
      setResponseId(null)
      setResponseText("")
      setNotice("Response sent to the customer.")
      router.refresh()
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The response could not be sent.")
    } finally {
      setResponsePending(false)
    }
  }

  return (
    <section className="order-1 rounded-lg border bg-background p-4 lg:col-start-1">
      <div className="mb-3">
        <p className="text-sm font-medium">Review submission history</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Each revision and customer decision is retained.
        </p>
      </div>
      <div className="space-y-3">
        {submissions.map((submission) => (
          <div key={submission.id} className="rounded-md border bg-muted/20 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">Revision {submission.revision}</span>
              <Badge variant="outline" className="capitalize">
                {submission.status.replaceAll("_", " ")}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Submitted {projectTimestamp(submission.submitted_at)}
              {submission.decided_at ? ` · Decided ${projectTimestamp(submission.decided_at)}` : ""}
            </p>
            {submission.project_review_files.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs">
                {submission.project_review_files.map((file) => (
                  <li key={file.id}>
                    {fileUrls[file.id] ? (
                      <a href={fileUrls[file.id]} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                        {file.original_filename}
                      </a>
                    ) : (
                      <span>{file.original_filename}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {submission.decision_notes && (
              <p className="mt-2 whitespace-pre-wrap rounded bg-background px-2 py-1.5 text-xs text-muted-foreground">
                Customer: {submission.decision_notes}
              </p>
            )}
            {submission.admin_response && (
              <p className="mt-2 whitespace-pre-wrap rounded bg-blue-50 px-2 py-1.5 text-xs text-blue-900">
                Admin: {submission.admin_response}
              </p>
            )}
            {submission.status === "needs_details" && (
              <div className="mt-3 border-t pt-3">
                {responseId === submission.id ? (
                  <div className="space-y-2">
                    <Textarea
                      value={responseText}
                      onChange={(event) => setResponseText(event.target.value)}
                      maxLength={2000}
                      rows={3}
                      placeholder="Respond to the customer’s questions…"
                    />
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={responsePending || !responseText.trim()}
                        onClick={() => void respondToRequest(submission.id)}
                      >
                        {responsePending ? "Sending…" : "Send response"}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setResponseId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => setResponseId(submission.id)}>
                    Respond to customer
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

function AdminMessageComposer({
  projectId,
  adminUserId,
  onMessageSent,
}: {
  projectId: string
  adminUserId: string
  onMessageSent: () => void
}) {
  const [message, setMessage] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const setNotice = useStatusNotice()
  const attachmentInputRef = useRef<HTMLInputElement>(null)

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
      if (attachmentInputRef.current) attachmentInputRef.current.value = ""
      setNotice("Message sent to the customer.")
      onMessageSent()
    } catch {
      setNotice("The message could not be sent. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={sendMessage}
      aria-busy={pending}
      className="space-y-3 border-t bg-background p-4 sm:p-5"
    >
      {file && (
        <div className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5">
          <Paperclip aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground" title={file.name}>
            {file.name}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            aria-label={`Remove ${file.name}`}
            disabled={pending}
            onClick={() => {
              setFile(null)
              if (attachmentInputRef.current) attachmentInputRef.current.value = ""
            }}
          >
            <X aria-hidden="true" className="size-3.5" />
          </Button>
        </div>
      )}
      <div className="flex min-w-0 items-end gap-2">
        <Input
          ref={attachmentInputRef}
          id={`message-attachment-${projectId}`}
          className="peer sr-only"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
          disabled={pending}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        <Label
          htmlFor={`message-attachment-${projectId}`}
          className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-md border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        >
          <Paperclip aria-hidden="true" className="size-4" />
          <span className="sr-only">Attach a file</span>
        </Label>
        <Textarea
          required
          maxLength={2000}
          rows={2}
          value={message}
          disabled={pending}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Write a message to the customer…"
          aria-label="Type a message to the customer"
          className="min-h-10 min-w-0 flex-1 resize-y"
        />
        <Button type="submit" disabled={pending || !message.trim()} className="shrink-0">
          <Send aria-hidden="true" data-icon="inline-start" className="size-4" />
          {pending ? "Sending…" : "Send"}
        </Button>
      </div>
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
  customerName,
  projectComplete,
  projectCreatedAt,
  refreshVersion,
}: {
  projectId: string
  adminUserId: string
  customerName: string
  projectComplete: boolean
  projectCreatedAt: string | null
  refreshVersion: number
}) {
  const [updates, setUpdates] = useState<AdminProjectUpdate[]>([])
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [reloadCount, setReloadCount] = useState(0)
  const [activePanel, setActivePanel] = useState<"messages" | "activity">("messages")
  const [showAllActivity, setShowAllActivity] = useState(false)
  const messageListRef = useRef<HTMLDivElement>(null)
  const activityPanelRef = useRef<HTMLElement>(null)

  useEffect(() => {
    let active = true
    const client = createClient()
    setLoading(true)
    setLoadError("")
    setUpdates([])
    setAttachmentUrls({})
    void Promise.resolve(
      client
        .from("project_updates")
        .select("id,update_type,title,message,attachment_path,attachment_name,created_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false })
        .limit(50),
    )
      .then(async ({ data, error }) => {
        if (error) {
          if (active) {
            setLoadError("Project messages and activity could not be loaded.")
            setLoading(false)
          }
          return
        }

        const nextUpdates = [...(data ?? [])].reverse() as AdminProjectUpdate[]
        const signedEntries = await Promise.all(
          nextUpdates
            .filter((update) => update.attachment_path)
            .map(async (update) => {
              const { data: signed } = await client.storage
                .from("project-attachments")
                .createSignedUrl(update.attachment_path!, 3600)
              return signed?.signedUrl ? [update.id, signed.signedUrl] as const : null
            }),
        )
        if (active) {
          setUpdates(nextUpdates)
          setAttachmentUrls(
            Object.fromEntries(
              signedEntries.filter(
                (entry): entry is readonly [string, string] => Boolean(entry),
              ),
            ),
          )
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) {
          setLoadError("Project messages and activity could not be loaded.")
          setLoading(false)
        }
      })
    return () => { active = false }
  }, [projectId, reloadCount, refreshVersion])

  useEffect(() => {
    if (activePanel !== "messages" || loading || loadError) return

    const frame = window.requestAnimationFrame(() => {
      const messageList = messageListRef.current
      if (messageList) {
        messageList.scrollTo({
          top: messageList.scrollHeight,
          behavior: "smooth",
        })
      }
    })
    return () => window.cancelAnimationFrame(frame)
  }, [activePanel, loading, loadError, updates.length])

  useEffect(() => {
    if (activePanel !== "activity" || !showAllActivity || loading || loadError) return

    const frame = window.requestAnimationFrame(() => {
      const activityPanel = activityPanelRef.current
      if (activityPanel) activityPanel.scrollTop = activityPanel.scrollHeight
    })
    return () => window.cancelAnimationFrame(frame)
  }, [activePanel, loading, loadError, showAllActivity])

  const attachment = (
    update: AdminProjectUpdate,
    supportMessage = false,
  ) =>
    update.attachment_name &&
    (attachmentUrls[update.id] ? (
      <a
        href={attachmentUrls[update.id]}
        target="_blank"
        rel="noreferrer"
        className={`mt-2 inline-flex max-w-full items-start gap-1 break-all text-xs font-medium underline-offset-2 hover:underline ${
          supportMessage ? "text-primary-foreground" : "text-primary"
        }`}
      >
        <Paperclip aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        Open attachment: {update.attachment_name}
      </a>
    ) : (
      <p className={`mt-2 break-all text-xs ${
        supportMessage ? "text-primary-foreground/80" : "text-muted-foreground"
      }`}>
        Attachment link unavailable: {update.attachment_name}
      </p>
    ))

  const messages = updates
    .filter((update) =>
      ["client_response", "details_requested", "admin_message"].includes(
        update.update_type,
      ),
    )
  const hasProjectCreatedEvent = updates.some(
    (update) =>
      update.update_type === "project_created" ||
      update.title.trim().toLowerCase() === "project created",
  )
  const createdEvent: AdminProjectUpdate | null =
    projectCreatedAt && !hasProjectCreatedEvent
      ? {
          id: `project-created-${projectId}`,
          update_type: "project_created",
          title: "Project created",
          message: "",
          attachment_path: null,
          attachment_name: null,
          created_at: projectCreatedAt,
        }
      : null
  const activities = createdEvent
    ? [...updates, createdEvent].sort(
        (first, second) =>
          new Date(first.created_at).getTime() -
          new Date(second.created_at).getTime(),
      )
    : updates
  const visibleActivities = showAllActivity ? activities : activities.slice(-3)

  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle>Communication</CardTitle>
        <CardDescription className="mt-1">
          Customer conversation and project history.
        </CardDescription>
      </CardHeader>
      <div role="group" aria-label="Project communication sections" className="grid grid-cols-2 border-y px-4">
        <button
          type="button"
          aria-pressed={activePanel === "messages"}
          onClick={() => setActivePanel("messages")}
          className={`inline-flex min-h-11 items-center justify-center gap-2 border-b-2 px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activePanel === "messages"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <MessageCircle aria-hidden="true" className="size-4" />
          Messages
        </button>
        <button
          type="button"
          aria-pressed={activePanel === "activity"}
          onClick={() => setActivePanel("activity")}
          className={`inline-flex min-h-11 items-center justify-center gap-2 border-b-2 px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activePanel === "activity"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Activity aria-hidden="true" className="size-4" />
          Activity
        </button>
      </div>
      <div className="min-w-0">
        {activePanel === "messages" ? (
          <section
            id="project-messages-panel"
            aria-label="Project messages"
          >
            <div
              ref={messageListRef}
              role="log"
              aria-label="Project conversation"
              aria-live="polite"
              aria-relevant="additions text"
              aria-busy={loading}
              className="max-h-[60vh] min-h-[260px] space-y-4 overflow-y-auto bg-muted/20 px-4 py-5 sm:px-5 lg:max-h-[560px]"
            >
              {loading ? (
                <div className="space-y-4" aria-label="Loading messages">
                  <div className="h-16 w-4/5 animate-pulse rounded-xl bg-background" />
                  <div className="ml-auto h-16 w-4/5 animate-pulse rounded-xl bg-primary/10" />
                  <div className="h-16 w-3/5 animate-pulse rounded-xl bg-background" />
                </div>
              ) : loadError ? (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/25 bg-background px-4 py-5 text-center"
                >
                  <p className="text-sm text-destructive">{loadError}</p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => setReloadCount((count) => count + 1)}
                  >
                    Try again
                  </Button>
                </div>
              ) : messages.length === 0 ? (
                <Empty text="No messages yet. Send the customer a note to start the conversation." />
              ) : (
                messages.map((update, index) => {
                  const isClientMessage = update.update_type === "client_response"
                  const isDetailsRequest = update.update_type === "details_requested"
                  const previousMessage = messages[index - 1]
                  const startsNewDay =
                    !previousMessage ||
                    projectDayKey(previousMessage.created_at) !==
                      projectDayKey(update.created_at)
                  const showTitle =
                    update.title &&
                    !["client response", "tsunami support message"].includes(
                      update.title.trim().toLowerCase(),
                    )
                  return (
                    <div key={update.id} className="space-y-3">
                      {startsNewDay && (
                        <div className="flex items-center gap-3 py-1">
                          <span aria-hidden="true" className="h-px flex-1 bg-border" />
                          <time
                            dateTime={update.created_at}
                            className="shrink-0 rounded-full bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground"
                          >
                            {projectDayLabel(update.created_at)}
                          </time>
                          <span aria-hidden="true" className="h-px flex-1 bg-border" />
                        </div>
                      )}
                      <div
                        className={`flex items-end gap-2 ${
                          isClientMessage ? "justify-start" : "justify-end"
                        }`}
                      >
                        {isClientMessage && (
                          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border">
                            <UserRound aria-hidden="true" className="size-3.5" />
                          </span>
                        )}
                        <article
                          className={`min-w-0 max-w-[85%] rounded-xl border px-3.5 py-3 sm:px-4 ${
                            isClientMessage
                              ? "rounded-bl-sm border-border bg-background"
                              : isDetailsRequest
                                ? "rounded-br-sm border-amber-200 bg-amber-50 text-amber-950"
                                : "rounded-br-sm border-primary bg-primary text-primary-foreground"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <p className={`text-xs font-semibold ${
                              isClientMessage
                                ? "text-foreground"
                                : isDetailsRequest
                                  ? "text-amber-950"
                                  : "text-primary-foreground/95"
                            }`}>
                              {isClientMessage ? customerName : "Tsunami Support"}
                            </p>
                            <time
                              className={`text-[11px] ${
                                isClientMessage
                                  ? "text-muted-foreground"
                                  : isDetailsRequest
                                    ? "text-amber-800"
                                    : "text-primary-foreground/75"
                              }`}
                              dateTime={update.created_at}
                            >
                              {projectTime(update.created_at)}
                            </time>
                          </div>
                          {showTitle && (
                            <p className="mt-1 text-xs font-medium opacity-80">{update.title}</p>
                          )}
                          {update.message && (
                            <p className="mt-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-6">
                              {update.message}
                            </p>
                          )}
                          {attachment(update, !isClientMessage && !isDetailsRequest)}
                        </article>
                        {!isClientMessage && (
                          <span className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full ${
                            isDetailsRequest
                              ? "bg-amber-100 text-amber-800"
                              : "bg-primary/10 text-primary"
                          }`}>
                            <Waves aria-hidden="true" className="size-3.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>
            {!loadError && !projectComplete && (
              <AdminMessageComposer
                projectId={projectId}
                adminUserId={adminUserId}
                onMessageSent={() => setReloadCount((count) => count + 1)}
              />
            )}
            {projectComplete && (
              <p className="flex items-center gap-2 border-t bg-muted/30 px-4 py-3 text-xs text-muted-foreground sm:px-5">
                Communication is closed because this project is complete.
              </p>
            )}
          </section>
        ) : (
          <section
            ref={activityPanelRef}
            id="project-activity-panel"
            aria-label="Project activity"
            aria-busy={loading}
            className="max-h-[60vh] min-h-[260px] overflow-y-auto p-4 lg:max-h-[620px]"
          >
            {loading ? (
              <div className="space-y-4" aria-label="Loading project activity">
                <div className="h-14 animate-pulse rounded-lg bg-muted/50" />
                <div className="h-14 animate-pulse rounded-lg bg-muted/50" />
                <div className="h-14 animate-pulse rounded-lg bg-muted/50" />
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/25 bg-background px-4 py-5 text-center"
              >
                <p className="text-sm text-destructive">{loadError}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setReloadCount((count) => count + 1)}
                >
                  Try again
                </Button>
              </div>
            ) : activities.length === 0 ? (
              <Empty text="No project activity yet. Workflow changes will appear here." />
            ) : (
              <>
                <ol
                  id="project-activity-list"
                  aria-label="Project events in chronological order"
                  className="space-y-4"
                >
                  {visibleActivities.map((update, index) => {
                    const isMessage = ["client_response", "details_requested", "admin_message"].includes(
                      update.update_type,
                    )
                    const title = update.title.toLowerCase()
                    const isTeamEvent = title.includes("team") || title.includes("assign")
                    const isPaymentEvent = title.includes("payment") || title.includes("invoice")
                    const isCreationEvent = title.includes("project created")
                    const Icon = isMessage
                      ? update.update_type === "details_requested"
                        ? CircleHelp
                        : MessageCircle
                      : isPaymentEvent
                        ? CreditCard
                        : isTeamEvent
                          ? Users
                          : isCreationEvent
                            ? FileText
                            : update.update_type === "workflow"
                              ? CheckCircle2
                              : Activity
                    const category =
                      update.update_type === "client_response"
                        ? "Customer message"
                        : update.update_type === "admin_message"
                          ? "Staff message"
                          : update.update_type === "details_requested"
                            ? "Information requested"
                            : isPaymentEvent
                              ? "Payment update"
                              : isTeamEvent
                                ? "Team assignment"
                                : isCreationEvent
                                  ? "Project created"
                                  : update.update_type === "workflow"
                                    ? "Workflow update"
                                    : "Project update"
                    const iconColor =
                      update.update_type === "details_requested"
                        ? "text-amber-700"
                        : isPaymentEvent
                          ? "text-emerald-700"
                          : isTeamEvent
                            ? "text-violet-700"
                            : "text-primary"
                    return (
                      <li key={update.id} className="relative flex gap-3">
                        {index < visibleActivities.length - 1 && (
                          <span aria-hidden="true" className="absolute bottom-[-1rem] left-3.5 top-8 w-px bg-border" />
                        )}
                        <span className={`relative z-10 inline-flex size-7 shrink-0 items-center justify-center rounded-full border bg-background ${iconColor}`}>
                          <Icon aria-hidden="true" className="size-4" />
                        </span>
                        <article className="min-w-0 flex-1 pb-1">
                          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <p className="text-xs font-medium text-muted-foreground">
                              {category}
                            </p>
                            <time
                              className="text-xs text-muted-foreground"
                              dateTime={update.created_at}
                            >
                              {projectTimestamp(update.created_at)}
                            </time>
                          </div>
                          {update.title &&
                            !["client response", "tsunami support message"].includes(
                              update.title.trim().toLowerCase(),
                            ) && (
                              <p className="mt-1 text-sm font-semibold">
                                {update.title}
                              </p>
                            )}
                          {update.message && (
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-muted-foreground">
                              {update.message}
                            </p>
                          )}
                          {attachment(update)}
                        </article>
                      </li>
                    )
                  })}
                </ol>
                {activities.length > 3 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-4 w-full justify-between"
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
          </section>
        )}
      </div>
    </Card>
  )
}

function InquiriesView({
  inquiries,
  setInquiries,
}: {
  inquiries: AdminInquiry[]
  setInquiries: React.Dispatch<React.SetStateAction<AdminInquiry[]>>
}) {
  const [selectedId, setSelectedId] = useState<string | null>(inquiries[0]?.id ?? null)
  const [status, setStatus] = useState<AdminInquiry["status"]>(inquiries[0]?.status ?? "new")
  const [notes, setNotes] = useState(inquiries[0]?.internal_notes ?? "")
  const [response, setResponse] = useState(inquiries[0]?.response_message ?? "")
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState("")
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | AdminInquiry["status"]>("all")
  const [dateFilter, setDateFilter] = useState<"all" | "7" | "30">("all")
  const [confirmAction, setConfirmAction] = useState<"accept" | "decline" | "send" | null>(null)

  const counts = useMemo(() => ({
    total: inquiries.length,
    new: inquiries.filter((inquiry) => inquiry.status === "new").length,
    in_discussion: inquiries.filter((inquiry) => inquiry.status === "in_discussion").length,
    accepted: inquiries.filter((inquiry) => inquiry.status === "accepted").length,
    declined: inquiries.filter((inquiry) => inquiry.status === "declined").length,
  }), [inquiries])

  const visibleInquiries = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase()
    const since = dateFilter === "all" ? null : Date.now() - Number(dateFilter) * 24 * 60 * 60 * 1000
    return inquiries.filter((inquiry) => {
      const searchable = `${inquiry.full_name} ${inquiry.email} ${inquiry.business_name} ${inquiry.service}`.toLowerCase()
      const submitted = new Date(inquiry.submitted_at || inquiry.created_at).getTime()
      return (!normalizedSearch || searchable.includes(normalizedSearch)) &&
        (statusFilter === "all" || inquiry.status === statusFilter) &&
        (!since || submitted >= since)
    })
  }, [dateFilter, inquiries, search, statusFilter])

  const selected = inquiries.find((inquiry) => inquiry.id === selectedId) ?? null
  const statusLabel = (value: AdminInquiry["status"]) => value === "in_discussion" ? "In discussion" : value.charAt(0).toUpperCase() + value.slice(1)
  const statusClasses: Record<AdminInquiry["status"], string> = {
    new: "border-blue-200 bg-blue-50 text-blue-700",
    contacted: "border-sky-200 bg-sky-50 text-sky-700",
    in_discussion: "border-violet-200 bg-violet-50 text-violet-700",
    accepted: "border-emerald-200 bg-emerald-50 text-emerald-700",
    declined: "border-slate-200 bg-slate-100 text-slate-600",
  }
  const projectTypes = selected?.service.split(",").map((item) => item.trim()).filter(Boolean) ?? []

  function choose(inquiry: AdminInquiry) {
    setSelectedId(inquiry.id)
    setStatus(inquiry.status)
    setNotes(inquiry.internal_notes)
    setResponse(inquiry.response_message)
    setNotice("")
  }

  async function persist(nextStatus?: AdminInquiry["status"], sendResponse = false) {
    if (!selected) return
    if (sendResponse && !response.trim()) {
      setNotice("Write a customer response before sending it.")
      return
    }
    setPending(true)
    setNotice("")
    try {
      const result = await fetch(`/api/admin/inquiries/${selected.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus ?? status, internalNotes: notes, responseMessage: response, sendResponse }),
      })
      const data = await result.json().catch(() => null) as { inquiry?: AdminInquiry; error?: string } | null
      if (!result.ok || !data?.inquiry) throw new Error(data?.error ?? "Unable to save inquiry.")
      setInquiries((current) => current.map((item) => item.id === selected.id ? data.inquiry! : item))
      setStatus(data.inquiry.status)
      setNotice(sendResponse ? "Response sent successfully." : "Inquiry changes saved.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to save inquiry.")
    } finally {
      setPending(false)
      setConfirmAction(null)
    }
  }

  async function invite() {
    if (!selected) return
    setPending(true)
    setNotice("")
    try {
      const result = await fetch(`/api/admin/inquiries/${selected.id}/invite`, { method: "POST" })
      const data = await result.json().catch(() => null) as { error?: string } | null
      if (!result.ok) throw new Error(data?.error ?? "Unable to send invitation.")
      setInquiries((current) => current.map((item) => item.id === selected.id ? { ...item, invited_at: new Date().toISOString() } : item))
      setNotice("Invitation sent. The customer can now complete account setup.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to send invitation.")
    } finally {
      setPending(false)
    }
  }

  function statusAction(nextStatus: AdminInquiry["status"]) {
    if (nextStatus === "accepted") return setConfirmAction("accept")
    if (nextStatus === "declined") return setConfirmAction("decline")
    void persist(nextStatus)
  }

  const actionLabel = status === "new" ? "Mark as contacted" : status === "contacted" ? "Move to discussion" : status === "in_discussion" ? "Accept inquiry" : null

  return <div className="space-y-6">
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-blue-700">Customer pipeline</p>
        <h2 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">Inquiries</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Review new opportunities, keep your follow-up organized, and move qualified customers into the portal.</p>
      </div>
      <div className="flex items-center gap-2 text-sm text-slate-500"><Clock3 className="size-4" aria-hidden="true" />{counts.new} need{counts.new === 1 ? "s" : ""} your attention</div>
    </div>

    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {(["total", "new", "in_discussion", "accepted", "declined"] as const).map((key) => {
        const active = key === "total" ? statusFilter === "all" : statusFilter === key
        return <button key={key} type="button" onClick={() => setStatusFilter(key === "total" ? "all" : key)} className={`rounded-xl border bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${active ? "border-blue-500 ring-1 ring-blue-500/20" : "border-slate-200"}`}><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{key === "total" ? "Total inquiries" : statusLabel(key)}</p><p className="mt-2 text-2xl font-semibold text-slate-950">{counts[key]}</p></button>
      })}
    </div>

    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm md:flex-row md:items-center">
      <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" /><Input aria-label="Search inquiries" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer, email, company, or service" className="h-10 border-slate-200 pl-9 shadow-none" /></div>
      <div className="flex flex-col gap-3 sm:flex-row"><div className="relative"><Filter className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" /><select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="h-10 w-full rounded-md border border-slate-200 bg-white pl-9 pr-8 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:w-44"><option value="all">All statuses</option><option value="new">New</option><option value="contacted">Contacted</option><option value="in_discussion">In discussion</option><option value="accepted">Accepted</option><option value="declined">Declined</option></select></div><select aria-label="Filter by date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value as typeof dateFilter)} className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"><option value="all">Any date</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select></div>
    </div>

    <div className="grid min-h-[620px] gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.55fr)]">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Inquiry list">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><div><h3 className="text-sm font-semibold text-slate-950">Inbox</h3><p className="mt-0.5 text-xs text-slate-500">{visibleInquiries.length} of {inquiries.length} inquiries</p></div><Badge variant="outline" className="font-medium">{counts.new} new</Badge></div>
        <div className="max-h-[720px] overflow-y-auto">
          {visibleInquiries.length === 0 ? <div className="p-6"><Empty text={inquiries.length === 0 ? "No inquiries have been submitted yet." : "No inquiries match these filters."} /></div> : visibleInquiries.map((inquiry) => {
            const isSelected = selected?.id === inquiry.id
            return <button key={inquiry.id} type="button" onClick={() => choose(inquiry)} className={`group w-full border-b border-slate-100 px-4 py-4 text-left transition last:border-0 hover:bg-blue-50/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${isSelected ? "bg-blue-50/70" : "bg-white"}`}><div className="flex items-start gap-3"><span className={`mt-1 size-2 shrink-0 rounded-full ${inquiry.status === "new" ? "bg-blue-600" : "bg-slate-300"}`} aria-label={inquiry.status === "new" ? "Unread" : "Reviewed"} /><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-2"><p className="truncate text-sm font-semibold text-slate-950">{inquiry.full_name}</p><Badge variant="outline" className={`shrink-0 border text-[11px] ${inquiry.is_suspicious ? "border-amber-200 bg-amber-50 text-amber-700" : statusClasses[inquiry.status]}`}>{inquiry.is_suspicious ? "Review" : statusLabel(inquiry.status)}</Badge></div><p className="mt-1 truncate text-xs text-slate-500">{inquiry.business_name || inquiry.email}</p><div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-400"><span>{new Date(inquiry.submitted_at || inquiry.created_at).toLocaleDateString()}</span>{inquiry.is_suspicious && <span className="inline-flex items-center gap-1 text-amber-700"><AlertTriangle className="size-3" aria-hidden="true" />Spam signals</span>}</div></div></div></button>
          })}
        </div>
      </section>

      {selected ? <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-label="Inquiry details">
        <div className="border-b border-slate-200 px-5 py-5 sm:px-7"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="text-2xl font-semibold tracking-tight text-slate-950">{selected.full_name}</h3><span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClasses[status]}`}>{statusLabel(status)}</span></div><p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500"><a href={`mailto:${selected.email}`} className="inline-flex items-center gap-1.5 text-blue-700 hover:underline"><Mail className="size-3.5" aria-hidden="true" />{selected.email}</a>{selected.business_name && <span className="inline-flex items-center gap-1.5"><Building2 className="size-3.5" aria-hidden="true" />{selected.business_name}</span>}</p></div><div className="flex items-center gap-2"><a href={`mailto:${selected.email}`} className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-200 px-3 text-sm font-medium text-slate-700 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"><Mail className="size-4" aria-hidden="true" />Email</a><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="More inquiry actions" className="size-9"><MoreHorizontal className="size-4" aria-hidden="true" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">{status === "new" && <DropdownMenuItem onClick={() => statusAction("contacted")}>Mark as contacted</DropdownMenuItem>}{(status === "new" || status === "contacted") && <DropdownMenuItem onClick={() => statusAction("in_discussion")}>Move to discussion</DropdownMenuItem>}{status !== "declined" && <><DropdownMenuSeparator /><DropdownMenuItem onClick={() => statusAction("declined")} className="text-rose-700">Decline inquiry</DropdownMenuItem></>}</DropdownMenuContent></DropdownMenu></div></div></div>
        <div className="max-h-[760px] overflow-y-auto px-5 py-5 sm:px-7">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(260px,0.8fr)]">
            <div className="space-y-5">
              <section><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-semibold text-slate-950">Project details</h4><span className="text-xs text-slate-400">Original submission</span></div><div className="rounded-lg border border-slate-200 bg-slate-50/60 p-4"><div className="flex flex-wrap gap-2">{projectTypes.length ? projectTypes.map((type) => <span key={type} className="rounded-md border border-blue-100 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">{type}</span>) : <span className="text-sm text-slate-500">No project type provided</span>}</div><p className="mt-4 whitespace-pre-wrap text-[15px] leading-7 text-slate-700">{selected.description}</p>{selected.budget && <p className="mt-4 border-t border-slate-200 pt-3 text-sm text-slate-600"><span className="font-semibold text-slate-900">Budget:</span> {selected.budget}</p>}</div></section>
              <section className="rounded-lg border border-slate-200 p-4"><div className="mb-3 flex items-center justify-between"><div><h4 className="text-sm font-semibold text-slate-950">Internal notes</h4><p className="mt-1 text-xs text-slate-500">Private to Tsunami administrators. Never sent to the customer.</p></div><Pencil className="size-4 text-slate-400" aria-hidden="true" /></div><Textarea aria-label="Internal notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={5000} placeholder="Add context, follow-up reminders, or internal observations…" className="min-h-28 resize-y border-slate-200 text-sm shadow-none focus-visible:ring-blue-500" /></section>
              <section className="rounded-lg border border-blue-100 bg-blue-50/40 p-4"><div className="mb-3 flex items-start justify-between gap-3"><div><h4 className="flex items-center gap-2 text-sm font-semibold text-slate-950"><MessageCircle className="size-4 text-blue-700" aria-hidden="true" />Customer response</h4><p className="mt-1 text-xs text-slate-600">Prepare a reply to <span className="font-medium">{selected.email}</span>. Save it as a draft or send it after review.</p></div><Send className="size-4 text-blue-600" aria-hidden="true" /></div><Textarea aria-label="Customer response" value={response} onChange={(event) => setResponse(event.target.value)} maxLength={4000} placeholder="Write a clear next step for the customer…" className="min-h-32 resize-y border-blue-200 bg-white text-sm shadow-none focus-visible:ring-blue-500" /><div className="mt-3 flex flex-wrap items-center justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => void persist()} className="border-blue-200 bg-white text-blue-700 hover:bg-blue-50">Save draft</Button><Button type="button" disabled={pending || !response.trim()} onClick={() => setConfirmAction("send")} className="gap-2 bg-blue-700 text-white shadow-sm hover:bg-blue-800"><Send className="size-3.5" aria-hidden="true" />Send response</Button></div></section>
            </div>
            <aside className="space-y-5">
              <section className="rounded-lg border border-slate-200 p-4"><h4 className="text-sm font-semibold text-slate-950">Submission details</h4><dl className="mt-3 space-y-3 text-sm"><div className="flex justify-between gap-4"><dt className="text-slate-500">Submitted</dt><dd className="text-right font-medium text-slate-700">{new Date(selected.submitted_at || selected.created_at).toLocaleString()}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Last updated</dt><dd className="text-right font-medium text-slate-700">{new Date(selected.updated_at).toLocaleString()}</dd></div><div className="flex justify-between gap-4"><dt className="text-slate-500">Customer account</dt><dd className="text-right font-medium text-slate-700">{selected.user_id ? "Created" : "Not created"}</dd></div></dl></section>
              {selected.is_suspicious && <section className="rounded-lg border border-amber-200 bg-amber-50 p-4"><h4 className="flex items-center gap-2 text-sm font-semibold text-amber-950"><AlertTriangle className="size-4" aria-hidden="true" />Review signals</h4><p className="mt-2 text-xs leading-5 text-amber-900">This inquiry was flagged for administrator review. It remains a normal inquiry record and is not automatically spam.</p><div className="mt-3 flex flex-wrap gap-1.5">{(selected.spam_signals ?? []).map((signal) => <span key={signal} className="rounded border border-amber-200 bg-white/70 px-2 py-1 text-[11px] font-medium text-amber-800">{signal.replaceAll("_", " ")}</span>)}</div><p className="mt-3 text-xs font-semibold text-amber-900">Risk score: {selected.spam_score ?? 0}</p></section>}
              <section className="rounded-lg border border-slate-200 p-4"><h4 className="text-sm font-semibold text-slate-950">Workflow</h4><p className="mt-1 text-xs leading-5 text-slate-500">Move this inquiry forward as the conversation progresses.</p><div className="mt-4 space-y-2">{actionLabel && <Button type="button" disabled={pending} onClick={() => statusAction(status === "new" ? "contacted" : status === "contacted" ? "in_discussion" : "accepted")} className="h-10 w-full justify-between bg-blue-700 px-3 text-sm text-white hover:bg-blue-800"><span className="flex items-center gap-2">{status === "in_discussion" ? <CheckCircle2 className="size-4" aria-hidden="true" /> : <ArrowUpRight className="size-4" aria-hidden="true" />}{actionLabel}</span><ChevronRight className="size-4" aria-hidden="true" /></Button>}{(status === "new" || status === "contacted" || status === "in_discussion") && <Button type="button" variant="outline" disabled={pending} onClick={() => statusAction("declined")} className="h-10 w-full justify-start gap-2 border-slate-200 text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"><X className="size-4" aria-hidden="true" />Decline inquiry</Button>}{status === "accepted" && !selected.invited_at && !selected.user_id && <Button type="button" disabled={pending} onClick={() => void invite()} className="h-10 w-full justify-start gap-2 bg-emerald-600 text-white hover:bg-emerald-700"><UserPlus className="size-4" aria-hidden="true" />Invite customer</Button>}{selected.invited_at && <p className="flex items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700"><CheckCircle2 className="size-4" aria-hidden="true" />Invitation sent</p>}{status === "declined" && <p className="rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">This inquiry is closed. Its original submission remains available for reference.</p>}</div></section>
            </aside>
          </div>
          {notice && <p role="status" className={`mt-5 rounded-md border px-3 py-2 text-sm font-medium ${notice.includes("Unable") || notice.includes("before") ? "border-rose-200 bg-rose-50 text-rose-700" : "border-blue-100 bg-blue-50 text-blue-700"}`}>{notice}</p>}
          <div className="mt-5 flex justify-end border-t border-slate-200 pt-4"><Button type="button" disabled={pending} onClick={() => void persist()} className="gap-2 bg-slate-900 text-white hover:bg-slate-800"><Check className="size-4" aria-hidden="true" />{pending ? "Saving…" : "Save changes"}</Button></div>
        </div>
      </section> : <section className="flex min-h-[620px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center"><div><div className="mx-auto flex size-12 items-center justify-center rounded-full bg-blue-50 text-blue-700"><MessageCircle className="size-5" aria-hidden="true" /></div><h3 className="mt-4 text-lg font-semibold text-slate-950">Select an inquiry to begin</h3><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">Choose a customer from the inbox to review their project, add internal notes, or continue the conversation.</p></div></section>}
    </div>

    <Dialog open={Boolean(confirmAction)} onOpenChange={(open) => !open && setConfirmAction(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>{confirmAction === "accept" ? "Accept this inquiry?" : confirmAction === "decline" ? "Decline this inquiry?" : "Send this response?"}</DialogTitle><DialogDescription>{confirmAction === "accept" ? "This marks the opportunity as accepted and makes it eligible for a customer invitation." : confirmAction === "decline" ? "The inquiry will remain in your records, but it will be marked as declined." : `This email will be sent to ${selected?.email ?? "the customer"}. Review the response before sending.`}</DialogDescription></DialogHeader>{confirmAction === "send" && <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-3 text-sm leading-6 text-slate-700">{response}</div>}<div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={pending} onClick={() => setConfirmAction(null)}>Cancel</Button><Button type="button" disabled={pending} onClick={() => void persist(confirmAction === "accept" ? "accepted" : confirmAction === "decline" ? "declined" : undefined, confirmAction === "send")} className={confirmAction === "decline" ? "bg-rose-600 text-white hover:bg-rose-700" : "bg-blue-700 text-white hover:bg-blue-800"}>{pending ? "Working…" : confirmAction === "send" ? "Send response" : confirmAction === "accept" ? "Accept inquiry" : "Decline inquiry"}</Button></div>
      </DialogContent>
    </Dialog>
  </div>
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
      {text}
    </p>
  )
}
