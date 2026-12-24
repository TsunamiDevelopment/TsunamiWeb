"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js"
import { loadStripe } from "@stripe/stripe-js"
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleAlert,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  CreditCard,
  Clock3,
  Eye,
  FileText,
  LockKeyhole,
  LogOut,
  Maximize2,
  MessageCircle,
  Paperclip,
  Plus,
  Send,
  Users,
  UserCircle,
  Waves,
  Wrench,
  X,
} from "lucide-react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { projectRequestDetails } from "@/lib/projects/project-request-details"
import { useStatusNotice } from "@/components/portal/use-status-notice"
import { PasskeySettings } from "@/components/portal/passkey-settings"

export type PortalProfile = {
  id: string
  display_name: string
  company_name: string
  email: string | null
}

export type PortalProject = {
  id: string
  name: string
  description: string
  status: string
  due_date: string | null
  completed_at?: string | null
  updated_at?: string | null
  workflow_stage?: string
  approval_status?: string
  assigned_team?: string | null
  review_attachment_path?: string | null
  review_attachment_name?: string | null
  customer_review_status?: "pending" | "approved" | "declined" | "needs_details"
  customer_review_reason?: string | null
}

export type PortalReviewFile = {
  id: string
  storage_path: string
  original_filename: string
  mime_type: "image/jpeg" | "video/mp4"
  byte_size: number
  display_order: number
}

export type PortalReviewSubmission = {
  id: string
  revision: number
  status: "pending" | "approved" | "declined" | "needs_details" | "superseded"
  submitted_at: string
  decision_notes: string | null
  decided_at: string | null
  admin_response: string | null
  admin_responded_at: string | null
  project_review_files: PortalReviewFile[]
}

type PortalProjectUpdate = {
  id: string
  project_id: string
  update_type: string
  title: string
  message: string
  attachment_path: string | null
  attachment_name: string | null
  created_at: string
}

export type PortalInvoice = {
  id: string
  project_id?: string | null
  invoice_number: string
  description: string
  amount_cents: number
  status: string
  due_date: string | null
  amount_paid_cents?: number
  payments?: PortalInvoicePayment[]
}

export type PortalInvoicePayment = {
  id: string
  amount_cents: number
  paid_at: string
  stripe_payment_intent_id: string
}

const projectLabels: Record<string, string> = {
  planning: "Request created",
  approved: "Approved",
  team_assigned: "Team assigned",
  locked: "Approved",
  in_progress: "In progress",
  review: "Review materials",
  payment: "Ready for delivery",
  complete: "Finished",
  on_hold: "Needs more details",
}

const invoiceLabels: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting payment",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
}

const invoicePaidCents = (invoice: PortalInvoice) =>
  invoice.amount_paid_cents ?? 0

const invoiceRemainingCents = (invoice: PortalInvoice) =>
  Math.max(invoice.amount_cents - invoicePaidCents(invoice), 0)

const invoiceTaxCents = (amountCents: number, taxRatePercent: number) =>
  Math.round((amountCents * taxRatePercent) / 100)

const invoiceTotalCents = (amountCents: number, taxRatePercent: number) =>
  amountCents + invoiceTaxCents(amountCents, taxRatePercent)

const invoiceSubtotalFromTotalCents = (
  totalCents: number,
  taxRatePercent: number,
) => Math.round(totalCents / (1 + taxRatePercent / 100))

const isInvoicePastDue = (invoice: PortalInvoice) => {
  if (invoiceRemainingCents(invoice) === 0 || !invoice.due_date) return false

  const dueDate = Date.parse(`${invoice.due_date}T00:00:00Z`)
  const today = new Date()
  const todayUtc = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  )

  return !Number.isNaN(dueDate) && dueDate < todayUtc
}

const invoiceDisplayStatus = (invoice: PortalInvoice) =>
  invoice.amount_cents > 0 &&
  invoicePaidCents(invoice) >= invoice.amount_cents
    ? "paid"
    : isInvoicePastDue(invoice)
      ? "overdue"
      : invoicePaidCents(invoice) > 0
        ? "partially_paid"
        : invoice.status === "overdue"
          ? "sent"
          : invoice.status

const isInvoiceOverdue = (invoice: PortalInvoice) => isInvoicePastDue(invoice)

const invoiceCanBePaid = (invoice: PortalInvoice) =>
  !["paid", "cancelled", "draft"].includes(invoiceDisplayStatus(invoice)) &&
  invoiceRemainingCents(invoice) >= 50

const serviceTags = (services: string) =>
  services
    .split(/,\s*/)
    .map((service) => service.trim())
    .filter(Boolean)

const serviceOptions = [
  "Web design",
  "Website development",
  "Hosting",
  "Maintenance",
  "Something else",
]

const projectStatusClasses: Record<string, string> = {
  planning: "border-violet-200 bg-violet-50 text-violet-700",
  approved: "border-indigo-200 bg-indigo-50 text-indigo-700",
  team_assigned: "border-cyan-200 bg-cyan-50 text-cyan-700",
  locked: "border-indigo-200 bg-indigo-50 text-indigo-700",
  in_progress: "border-blue-200 bg-blue-50 text-blue-700",
  review: "border-amber-200 bg-amber-50 text-amber-700",
  payment: "border-orange-200 bg-orange-50 text-orange-700",
  complete: "border-emerald-200 bg-emerald-50 text-emerald-700",
  on_hold: "border-rose-200 bg-rose-50 text-rose-700",
}

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})
const stripePublishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
const stripePromise = stripePublishableKey?.startsWith("pk_test_") || stripePublishableKey?.startsWith("pk_live_")
  ? loadStripe(stripePublishableKey)
  : null

// Date-only values are parsed using UTC to avoid timezone shifts.
const date = (value: string | null) => {
  if (!value) return "Not scheduled"

  const parsed = new Date(`${value}T00:00:00Z`)

  if (Number.isNaN(parsed.getTime())) return "Not scheduled"

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ]

  return `${months[parsed.getUTCMonth()]} ${parsed.getUTCDate()}, ${parsed.getUTCFullYear()}`
}

// Explicit Mountain Time formatting guarantees identical server/client output.
const mountainDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Denver",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZoneName: "short",
})
const mountainDateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Denver",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

const dateTime = (value?: string | null) => {
  if (!value) return "Not available"

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) return "Not available"

  const parts = Object.fromEntries(
    mountainDateTimeFormatter.formatToParts(parsed).map((part) => [
      part.type,
      part.value,
    ]),
  )

  return `${parts.month} ${parts.day}, ${parts.year} at ${parts.hour}:${parts.minute} ${parts.dayPeriod} ${parts.timeZoneName}`
}

const mountainDateKey = (value: string) => {
  const parts = Object.fromEntries(
    mountainDateKeyFormatter.formatToParts(new Date(value)).map((part) => [
      part.type,
      part.value,
    ]),
  )

  return `${parts.year}-${parts.month}-${parts.day}`
}

const completionTiming = (
  dueDate: string | null,
  completedAt: string | null | undefined,
) => {
  if (!dueDate || !completedAt) return null

  const due = new Date(`${dueDate}T00:00:00Z`)
  const completed = new Date(mountainDateKey(completedAt))
  if (Number.isNaN(due.getTime()) || Number.isNaN(completed.getTime())) {
    return null
  }

  const dayDifference = Math.round(
    (completed.getTime() - due.getTime()) / 86_400_000,
  )

  if (dayDifference > 0) {
    return {
      label: `Completed ${dayDifference} ${dayDifference === 1 ? "day" : "days"} late`,
      className: "text-rose-700",
    }
  }

  if (dayDifference < 0) {
    const earlyDays = Math.abs(dayDifference)
    return {
      label: `Completed ${earlyDays} ${earlyDays === 1 ? "day" : "days"} early`,
      className: "text-emerald-700",
    }
  }

  return {
    label: "Completed on time",
    className: "text-emerald-700",
  }
}

const paymentDate = (value: string) => {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return "Date unavailable"

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ]

  return `${months[parsed.getUTCMonth()]} ${parsed.getUTCDate()}, ${parsed.getUTCFullYear()}`
}

function InvoiceDueDate({ invoice }: { invoice: PortalInvoice }) {
  const overdue = isInvoiceOverdue(invoice)

  return (
    <span className={overdue ? "text-rose-700" : undefined}>
      {invoice.due_date ? date(invoice.due_date) : "No due date"}
      {overdue && (
        <span className="ml-1 text-xs font-medium">(Overdue)</span>
      )}
    </span>
  )
}

const standardProjectStages = [
  "Request created",
  "Approved",
  "Team assigned",
  "In progress / making",
  "Review materials",
  "Ready for delivery",
  "Finished",
]

const projectStageIcons = {
  "Request created": ClipboardList,
  "Needs more details": CircleHelp,
  Approved: CheckCircle2,
  "Team assigned": Users,
  "In progress / making": Wrench,
  "Review materials": Eye,
  "Ready for delivery": CheckCircle2,
  Finished: CheckCircle2,
}

const projectStageDescriptions: Record<string, string> = {
  "Request created": "Your request is received and being reviewed.",
  "Needs more details": "Your team needs a little more information to continue.",
  Approved: "Your project is approved and ready for planning.",
  "Team assigned": "A project team has been assigned.",
  "In progress / making": "Your team is actively working on the project.",
  "Review materials": "Review the latest work and share your feedback.",
  "Ready for delivery":
    "Project materials are ready; delivery will follow invoice payment.",
  Finished: "Your project is complete.",
}

const effectiveWorkflowStage = (project: PortalProject) =>
  project.workflow_stage === "request_created" && project.status !== "planning"
    ? ({
        on_hold: "needs_details",
        in_progress: "in_progress",
        review: "review",
        complete: "finished",
      }[project.status] ?? project.workflow_stage)
    : (project.workflow_stage ??
      ({
        planning: "request_created",
        on_hold: "needs_details",
        in_progress: "in_progress",
        review: "review",
        complete: "finished",
      }[project.status] ?? "request_created"))

const normalizePortalProject = (project: PortalProject): PortalProject => ({
  ...project,
  status:
    project.workflow_stage === "approved" ||
    project.workflow_stage === "team_assigned" ||
    project.workflow_stage === "payment"
      ? project.workflow_stage
      : project.workflow_stage === "needs_details"
        ? "on_hold"
        : project.status,
})

const needsMoreDetails = (project: PortalProject) =>
  effectiveWorkflowStage(project) === "needs_details" ||
  project.approval_status === "needs_details" ||
  project.status === "on_hold"

const projectStages = (project: PortalProject) =>
  needsMoreDetails(project)
    ? ["Request created", "Needs more details", ...standardProjectStages.slice(1)]
    : standardProjectStages

const projectStageIndex = (project: PortalProject) =>
  needsMoreDetails(project)
    ? 1
    : ({
        request_created: 0,
        approved: 1,
        team_assigned: 2,
        in_progress: 3,
        review: 4,
        payment: 5,
        finished: 6,
      }[effectiveWorkflowStage(project)] ?? 0)

export function CustomerDashboard({
  profile,
  projects,
  invoices,
  paymentResult = null,
  invoiceTaxRatePercent,
  initialInvoiceId = null,
}: {
  profile: PortalProfile
  projects: PortalProject[]
  invoices: PortalInvoice[]
  paymentResult?: "success" | "cancelled" | null
  invoiceTaxRatePercent: number
  initialInvoiceId?: string | null
}) {
  const router = useRouter()

  const [projectList, setProjectList] = useState(projects)
  const [invoiceList, setInvoiceList] = useState(invoices)
  const [payingInvoice, setPayingInvoice] = useState<PortalInvoice | null>(null)
  const [paymentAmount, setPaymentAmount] = useState("")
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(
    null,
  )
  const [paymentTotalCents, setPaymentTotalCents] = useState<number | null>(
    null,
  )
  const [paymentPending, setPaymentPending] = useState(false)
  const setPaymentNotice = useStatusNotice()
  const [name, setName] = useState(profile.display_name)
  const [company, setCompany] = useState(profile.company_name)
  const setAccountNotice = useStatusNotice()
  const [savingAccount, setSavingAccount] = useState(false)
  const [activeView, setActiveView] = useState<"home" | "account">("home")
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("view") === "account") {
      router.replace("/account/settings")
    }
  }, [router])

  const [requestOpen, setRequestOpen] = useState(false)
  const [requestStep, setRequestStep] = useState(1)
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  const [otherServiceDescription, setOtherServiceDescription] = useState("")
  const [maintenanceWebsiteAnswer, setMaintenanceWebsiteAnswer] = useState<
    "yes" | "no" | ""
  >("")
  const [projectName, setProjectName] = useState("")
  const [projectDescription, setProjectDescription] = useState("")
  const [projectDueDate, setProjectDueDate] = useState("")
  const setProjectNotice = useStatusNotice()
  const [requestPending, setRequestPending] = useState(false)

  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (paymentResult === "success") {
      setPaymentNotice(
        "Payment submitted. Stripe confirmation is processing; the invoice will update when verified.",
      )
    } else if (paymentResult === "cancelled") {
      setPaymentNotice("Checkout was cancelled. No payment was submitted.")
    }
  }, [paymentResult, setPaymentNotice])

  useEffect(() => {
    setProjectList(projects)
  }, [projects])

  useEffect(() => {
    setInvoiceList(invoices)
  }, [invoices])

  useEffect(() => {
    if (!initialInvoiceId) return
    const invoice = invoices.find((item) => item.id === initialInvoiceId)
    if (!invoice || !invoiceCanBePaid(invoice)) return

    const remainingCents = invoiceRemainingCents(invoice)
    setPayingInvoice(invoice)
    setPaymentClientSecret(null)
    setPaymentTotalCents(null)
    setPaymentAmount(
      (
        invoiceTotalCents(remainingCents, invoiceTaxRatePercent) / 100
      ).toFixed(2),
    )
    router.replace("/portal", { scroll: false })
  }, [initialInvoiceId, invoiceTaxRatePercent, invoices, router])

  useEffect(() => {
    setName(profile.display_name)
    setCompany(profile.company_name)
  }, [profile.company_name, profile.display_name])

  useEffect(() => {
    const supabase = createClient()
    let refreshTimeout: ReturnType<typeof setTimeout> | undefined
    let projectRefreshTimeout: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      refreshTimeout = setTimeout(() => router.refresh(), 200)
    }
    const refreshProjects = () => {
      if (projectRefreshTimeout) clearTimeout(projectRefreshTimeout)
      projectRefreshTimeout = setTimeout(async () => {
        const { data, error } = await supabase
          .from("projects")
          .select(
            "id,name,description,status,due_date,updated_at,completed_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason",
          )
          .eq("user_id", profile.id)
          .order("created_at", { ascending: false })

        if (error) {
          console.error("Unable to refresh customer project progress:", error)
          refresh()
          return
        }

        setProjectList((data ?? []).map((project) => normalizePortalProject(project as PortalProject)))
      }, 150)
    }
    const channel = supabase
      .channel(`customer-billing-${profile.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoices",
          filter: `user_id=eq.${profile.id}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "invoice_payments" },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: `user_id=eq.${profile.id}`,
        },
        refreshProjects,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${profile.id}`,
        },
        refresh,
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Customer billing realtime subscription failed:", error)
        }
      })

    return () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      if (projectRefreshTimeout) clearTimeout(projectRefreshTimeout)
      void supabase.removeChannel(channel)
    }
  }, [profile.id, router])

  useEffect(() => {
    if (paymentResult !== "success") return

    let attempts = 0
    let timeout: ReturnType<typeof setTimeout>
    const refreshUntilConfirmed = () => {
      if (attempts >= 12) return
      attempts += 1
      router.refresh()
      timeout = setTimeout(refreshUntilConfirmed, 5000)
    }

    timeout = setTimeout(refreshUntilConfirmed, 2000)
    return () => clearTimeout(timeout)
  }, [paymentResult, router])

  useEffect(() => {
    function closeMenu(event: MouseEvent) {
      if (
        menuRef.current &&
        !menuRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false)
      }
    }

    document.addEventListener("mousedown", closeMenu)

    return () => {
      document.removeEventListener("mousedown", closeMenu)
    }
  }, [])

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingAccount(true)
    setAccountNotice("")

    try {
      const { error } = await createClient()
        .from("profiles")
        .update({
          display_name: name.trim(),
          company_name: company.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id)

      setAccountNotice(
        error
          ? "Couldn’t save your details. Please try again."
          : "Your account details have been saved.",
      )
    } catch {
      setAccountNotice("Couldn’t save your details. Please try again.")
    } finally {
      setSavingAccount(false)
    }
  }

  async function requestProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setRequestPending(true)
    setProjectNotice("")

    try {
      const response = await fetch("/api/portal/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim(),
          description: projectRequestDescription,
          dueDate: projectDueDate || null,
        }),
      })

      const result = (await response.json().catch(() => null)) as {
        project?: PortalProject
        error?: string
      } | null

      if (!response.ok || !result?.project) {
        setProjectNotice(
          result?.error ??
            "Couldn’t start the project request. Please try again.",
        )
        return
      }

      setProjectList((current) => [result.project!, ...current])
      setProjectName("")
      setProjectDescription("")
      setOtherServiceDescription("")
      setMaintenanceWebsiteAnswer("")
      setProjectDueDate("")
      setSelectedServices([])
      setRequestStep(1)
      setRequestOpen(false)
      setProjectNotice(
        "Project request submitted. Your project is now planning.",
      )
    } catch {
      setProjectNotice(
        "Couldn’t start the project request. Please try again.",
      )
    } finally {
      setRequestPending(false)
    }
  }

  async function beginInvoicePayment(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    if (!payingInvoice) return
    if (!stripePromise) {
      setPaymentNotice(
        "Card payments are not configured. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to your Stripe publishable key, then restart or redeploy the app.",
      )
      return
    }

    const enteredPaymentTotalCents = Math.round(Number(paymentAmount) * 100)
    const amountCents = invoiceSubtotalFromTotalCents(
      enteredPaymentTotalCents,
      invoiceTaxRatePercent,
    )
    const remainingCents = Math.max(
      payingInvoice.amount_cents - (payingInvoice.amount_paid_cents ?? 0),
      0,
    )
    if (
      !Number.isSafeInteger(enteredPaymentTotalCents) ||
      enteredPaymentTotalCents < invoiceTotalCents(50, invoiceTaxRatePercent) ||
      enteredPaymentTotalCents >
        invoiceTotalCents(remainingCents, invoiceTaxRatePercent) ||
      amountCents < 50 ||
      amountCents > remainingCents
    ) {
      setPaymentNotice(
        "Enter at least $0.50 and no more than the remaining invoice balance.",
      )
      return
    }

    setPaymentPending(true)
    try {
      const response = await fetch(
        `/api/invoices/${payingInvoice.id}/payment-intent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ amountCents }),
        },
      )
      const result = (await response.json().catch(() => null)) as {
        clientSecret?: unknown
        error?: unknown
        paymentConfirmed?: unknown
        paymentPending?: unknown
        totalCents?: unknown
      } | null
      if (result?.paymentPending === true) router.refresh()
      if (response.ok && result?.paymentConfirmed === true) {
        setPaymentNotice("Your previous payment is confirmed. Refreshing the invoice balance.")
        setPayingInvoice(null)
        setPaymentAmount("")
        setPaymentClientSecret(null)
        setPaymentTotalCents(null)
        router.refresh()
        return
      }
      if (!response.ok || typeof result?.clientSecret !== "string") {
        setPaymentNotice(
          typeof result?.error === "string"
            ? result.error
            : "Unable to prepare the secure card form. Please try again.",
        )
        return
      }

      setPaymentClientSecret(result.clientSecret)
      if (typeof result.totalCents === "number") {
        setPaymentTotalCents(result.totalCents)
      }
    } catch {
      setPaymentNotice("Unable to connect to Stripe. Please try again.")
    } finally {
      setPaymentPending(false)
    }
  }

  async function signOut() {
    await createClient().auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  const firstName =
    profile.display_name.trim().split(/\s+/)[0] || "there"

  const activeProjects = projectList.filter(
    (item) =>
      !["finished", "needs_details"].includes(effectiveWorkflowStage(item)),
  ).length

  const openInvoices = invoiceList.filter(
    (item) =>
      ["sent", "partially_paid", "overdue"].includes(invoiceDisplayStatus(item)) &&
      invoiceRemainingCents(item) > 0,
  )

  const outstanding = openInvoices.reduce(
    (sum, item) => sum + invoiceRemainingCents(item),
    0,
  )
  const paymentProject = payingInvoice?.project_id
    ? projectList.find((project) => project.id === payingInvoice.project_id)
    : undefined
  const paymentProjectDetails = paymentProject
    ? projectRequestDetails(paymentProject.description)
    : null
  const paymentRemainingCents = payingInvoice
    ? invoiceRemainingCents(payingInvoice)
    : 0
  const enteredPaymentTotalCents = Math.round(Number(paymentAmount) * 100)
  const paymentSubtotalCents = invoiceSubtotalFromTotalCents(
    enteredPaymentTotalCents,
    invoiceTaxRatePercent,
  )
  const hasValidPaymentAmount =
    Number.isSafeInteger(enteredPaymentTotalCents) &&
    enteredPaymentTotalCents >= invoiceTotalCents(50, invoiceTaxRatePercent) &&
    enteredPaymentTotalCents <=
      invoiceTotalCents(paymentRemainingCents, invoiceTaxRatePercent) &&
    paymentSubtotalCents >= 50 &&
    paymentSubtotalCents <= paymentRemainingCents
  const paymentTaxCents = hasValidPaymentAmount
    ? invoiceTaxCents(paymentSubtotalCents, invoiceTaxRatePercent)
    : 0
  const paymentTotalBeforeCheckoutCents = hasValidPaymentAmount
    ? paymentSubtotalCents + paymentTaxCents
    : null

  const hasOtherService = selectedServices.includes("Something else")
  const hasMaintenanceService = selectedServices.includes("Maintenance")
  const serviceSummary = `Services requested: ${selectedServices.join(", ")}`
  const otherNeedsLabel = "What you need: "
  const maintenanceWebsiteLabel =
    "Website already created by Tsunami Development: "
  const projectGoalsLabel = "Project goals: "
  const maxOtherServiceDescriptionLength = Math.max(
    0,
    1000 -
      serviceSummary.length -
      2 -
      otherNeedsLabel.length -
      2 -
      (hasMaintenanceService
        ? maintenanceWebsiteLabel.length + "yes".length + 2
        : 0) -
      projectGoalsLabel.length -
      projectDescription.length,
  )
  const maxProjectDescriptionLength = Math.max(
    0,
    1000 -
      serviceSummary.length -
      (hasOtherService
        ? 2 + otherNeedsLabel.length + otherServiceDescription.length
        : 0) -
      (hasMaintenanceService
        ? 2 +
          maintenanceWebsiteLabel.length +
          (maintenanceWebsiteAnswer || "yes").length
        : 0) -
      2 -
      projectGoalsLabel.length,
  )
  const projectRequestDescription = [
    serviceSummary,
    hasOtherService && otherServiceDescription.trim()
      ? `${otherNeedsLabel}${otherServiceDescription.trim()}`
      : "",
    hasMaintenanceService && maintenanceWebsiteAnswer
      ? `${maintenanceWebsiteLabel}${maintenanceWebsiteAnswer === "yes" ? "Yes" : "No"}`
      : "",
    projectDescription.trim()
      ? `${projectGoalsLabel}${projectDescription.trim()}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")

  const toggleService = (service: string) => {
    const isSelected = selectedServices.includes(service)

    setSelectedServices((current) =>
      isSelected
        ? current.filter((item) => item !== service)
        : [...current, service],
    )

    if (service === "Something else" && isSelected) {
      setOtherServiceDescription("")
    }
    if (service === "Maintenance" && isSelected) {
      setMaintenanceWebsiteAnswer("")
    }
  }

  const openProjectRequest = () => {
    setRequestStep(1)
    setProjectNotice("")
    setRequestOpen(true)
  }

  const continueRequest = (
    event: React.MouseEvent<HTMLButtonElement>,
  ) => {
    event.preventDefault()
    setRequestStep((current) => current + 1)
  }

  const handleRequestSubmit = (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    if (requestStep < 3) {
      event.preventDefault()
      return
    }

    void requestProject(event)
  }

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => setActiveView("home")}
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami{" "}
              <span className="font-normal text-muted-foreground">
                Client space
              </span>
            </span>
          </button>

          <div ref={menuRef} className="relative">
            <button
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((current) => !current)}
              className="flex items-center gap-2 rounded-full border bg-background px-2 py-1.5 text-sm font-medium hover:bg-muted"
            >
              <span className="inline-flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UserCircle aria-hidden="true" className="size-5" />
              </span>
              <span className="hidden max-w-32 truncate sm:inline">
                {profile.display_name || profile.email}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 z-20 w-56 rounded-lg border bg-background p-1 shadow-lg">
                <div className="border-b px-3 py-2">
                  <p className="truncate text-sm font-medium">
                    {profile.display_name || "Client account"}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {profile.email}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    router.push("/account/settings")
                    setMenuOpen(false)
                  }}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  Account settings
                </button>

                <button
                  type="button"
                  onClick={signOut}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                >
                  <LogOut aria-hidden="true" className="size-4" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {activeView === "account" ? (
        <AccountSettings
          name={name}
          company={company}
          email={profile.email}
          saving={savingAccount}
          setName={setName}
          setCompany={setCompany}
          saveProfile={saveProfile}
          back={() => setActiveView("home")}
        />
      ) : (
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
          <div className="mb-8 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              <p className="mb-2 text-sm font-semibold text-primary">
                CLIENT OVERVIEW
              </p>
              <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
                Good to see you, {firstName}.
              </h1>
              <p className="mt-3 text-muted-foreground">
                Here&apos;s the latest on your work with Tsunami Development.
              </p>
            </div>

            <Button asChild variant="outline">
              <a href="mailto:contact@tsunamidev.org">
                Contact your team
                <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
              </a>
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <SummaryCard
              icon={
                <BriefcaseBusiness
                  aria-hidden="true"
                  className="size-5"
                />
              }
              label="Active projects"
              value={String(activeProjects)}
              description="Open projects not finished or awaiting details"
            />
            <SummaryCard
              icon={<FileText aria-hidden="true" className="size-5" />}
              label="Open invoices"
              value={String(openInvoices.length)}
              description="Invoices awaiting payment"
            />
            <SummaryCard
              icon={
                <CreditCard aria-hidden="true" className="size-5" />
              }
              label="Outstanding balance"
              value={currency.format(outstanding / 100)}
              description="Remaining across open invoices"
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(17rem,0.85fr)]">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Your projects</CardTitle>
                <CardDescription>
                  Track progress, review updates, and open a project workspace.
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-col gap-4">
                {projectList.length ? (
                  projectList.map((project) => {
                    const details = projectRequestDetails(project.description)
                    const stages = projectStages(project)
                    const currentStage =
                      stages[projectStageIndex(project)] ?? stages[0]
                    const isCompleted =
                      project.status === "complete" ||
                      project.workflow_stage === "finished"

                    return (
                    <div
                      key={project.id}
                      className="flex w-full min-w-0 flex-col gap-4 rounded-lg border border-border/80 bg-background p-4 transition-colors hover:border-primary/40 sm:p-5"
                    >
                      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/portal/projects/${project.id}`)
                            }
                            className="group flex max-w-full items-center gap-2 text-left"
                          >
                            <h3 className="truncate font-semibold group-hover:text-primary">
                              {project.name}
                            </h3>
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-4 shrink-0 text-muted-foreground group-hover:text-primary"
                            />
                          </button>
                        </div>
                        <Badge
                          variant="outline"
                          className="w-fit shrink-0 border-blue-200 bg-blue-50 text-blue-700"
                        >
                          {currentStage}
                        </Badge>
                      </div>

                      {!isCompleted && details.services && (
                        <div className="rounded-md bg-muted/40 px-3 py-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            Requested services
                          </p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {serviceTags(details.services).map((service) => (
                              <Badge
                                key={service}
                                variant="outline"
                                className="border-border bg-background font-normal text-muted-foreground"
                              >
                                {service}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}

                      <ProjectProgressBar
                        project={project}
                        clientName={profile.display_name || "You"}
                        showMessages={false}
                        showStatusUpdates={false}
                        compact
                      />

                      <div className="flex flex-col gap-3 border-t pt-3 sm:flex-row sm:items-end sm:justify-between">
                        <dl className="grid min-w-0 flex-1 gap-3 text-xs sm:grid-cols-2">
                          {isCompleted ? (
                            <div>
                              <dt className="font-medium text-muted-foreground">
                                Completed
                              </dt>
                              <dd className="mt-1 font-semibold">
                                {dateTime(project.completed_at)}
                              </dd>
                            </div>
                          ) : (
                            <>
                              <div>
                                <dt className="font-medium text-muted-foreground">
                                  Target completion
                                </dt>
                                <dd className="mt-1 font-semibold">
                                  {date(project.due_date)}
                                </dd>
                              </div>
                              <div>
                                <dt className="font-medium text-muted-foreground">
                                  Last updated
                                </dt>
                                <dd className="mt-1 font-semibold">
                                  {dateTime(project.updated_at)}
                                </dd>
                              </div>
                            </>
                          )}
                        </dl>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full sm:w-auto"
                          onClick={() =>
                            router.push(`/portal/projects/${project.id}`)
                          }
                        >
                          View details
                        </Button>
                      </div>
                    </div>
                    )
                  })
                ) : (
                  <EmptyState
                    title="No projects yet"
                    body="Request your first project below to get started."
                  />
                )}
              </CardContent>
            </Card>

            <Card className="flex min-w-0 flex-col justify-between border-blue-100 bg-blue-50/40">
              <CardHeader>
                <div className="flex items-start gap-3">
                  <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-sm">
                    <BriefcaseBusiness aria-hidden="true" className="size-5" />
                  </span>
                  <div>
                    <CardTitle>Have a new idea?</CardTitle>
                    <CardDescription className="mt-1">
                      Tell us what you&apos;re planning and we&apos;ll help you
                      take the next step.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="flex flex-col gap-4">
                <p className="text-sm leading-6 text-muted-foreground">
                  Share the services you need, your goals, and an optional
                  target date. Your team will follow up in the portal.
                </p>
                <Button
                  type="button"
                  className="w-full sm:w-fit"
                  onClick={openProjectRequest}
                >
                  <Plus aria-hidden="true" data-icon="inline-start" />
                  Start a project request
                </Button>
              </CardContent>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>
                Review invoice totals, payments received, and the balance
                remaining.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {invoiceList.length ? (
                <div className="space-y-3">
                  {invoiceList.map((invoice) => {
                    const remainingCents = invoiceRemainingCents(invoice)
                    const invoiceStatus = invoiceDisplayStatus(invoice)
                    const canPay = invoiceCanBePaid(invoice)
                    const invoiceProject = invoice.project_id
                      ? projectList.find((project) => project.id === invoice.project_id)
                      : undefined

                    return (
                      <article
                        key={invoice.id}
                        className="min-w-0 rounded-lg border border-border/80 p-3 transition-colors hover:border-primary/30 sm:p-4"
                      >
                        <div className="grid items-center gap-3 sm:grid-cols-[minmax(7rem,0.8fr)_minmax(0,1.6fr)_minmax(8rem,0.85fr)_auto_auto]">
                          <div className="min-w-0">
                            <p className="break-all font-semibold">
                              {invoice.invoice_number}
                            </p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              Invoice
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium">
                              {invoiceProject?.name || invoice.description || "Professional services"}
                            </p>
                            {invoiceProject?.name && invoice.description && (
                              <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                                {invoice.description}
                              </p>
                            )}
                          </div>
                          <div className="text-sm">
                            <p className="text-xs text-muted-foreground">Due date</p>
                            <p className="mt-0.5 font-medium">
                              <InvoiceDueDate invoice={invoice} />
                            </p>
                          </div>
                          <InvoiceStatusBadge status={invoiceStatus} />
                          {canPay ? (
                            <Button
                              type="button"
                              size="sm"
                              className="w-full sm:w-auto"
                              onClick={() => router.push(`/portal/invoices/${invoice.id}`)}
                            >
                              Pay
                            </Button>
                          ) : (
                            <span className="hidden sm:block" aria-hidden="true" />
                          )}
                        </div>

                        <div className="mt-3 border-t pt-3">
                          <InvoiceBalanceSummary
                            invoice={invoice}
                            taxRatePercent={invoiceTaxRatePercent}
                          />
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <EmptyState
                  title="No invoices yet"
                  body="Your Tsunami team will add an invoice here when billing is ready."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog
        open={Boolean(payingInvoice)}
        onOpenChange={(open) => {
          if (!open && !paymentPending) {
            setPayingInvoice(null)
            setPaymentAmount("")
            setPaymentClientSecret(null)
            setPaymentTotalCents(null)
          }
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Pay invoice</DialogTitle>
            <DialogDescription>
              Pay the full balance or make a partial payment. You can use a
              different card for each payment.
            </DialogDescription>
          </DialogHeader>
          {payingInvoice && (
            <div className="overflow-hidden rounded-lg border text-sm">
                <div className="border-b bg-muted/30 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        Invoice {payingInvoice.invoice_number}
                      </p>
                      <p className="mt-1 leading-5 text-muted-foreground">
                        {payingInvoice.description || "Professional services"}
                      </p>
                    </div>
                    <InvoiceStatusBadge
                      status={invoiceDisplayStatus(payingInvoice)}
                    />
                  </div>

                  <dl className="mt-4 grid gap-3 border-t pt-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Billed to
                      </dt>
                      <dd className="mt-1 font-medium">
                        {profile.display_name.trim() ||
                          profile.company_name.trim() ||
                          profile.email ||
                          "Your account"}
                      </dd>
                    </div>
                    {profile.company_name.trim() &&
                      profile.display_name.trim() && (
                        <div>
                          <dt className="text-xs text-muted-foreground">
                            Company
                          </dt>
                          <dd className="mt-1 font-medium">
                            {profile.company_name}
                          </dd>
                        </div>
                      )}
                    <div>
                      <dt className="text-xs text-muted-foreground">Project</dt>
                      <dd className="mt-1 font-medium">
                        {paymentProject?.name ?? "General services"}
                      </dd>
                    </div>
                    {paymentProjectDetails?.services && (
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">
                          Requested services
                        </dt>
                        <dd className="mt-1 flex flex-wrap gap-1.5">
                          {serviceTags(paymentProjectDetails.services).map(
                            (service) => (
                              <Badge
                                key={service}
                                variant="outline"
                                className="border-border bg-background font-normal text-muted-foreground"
                              >
                                {service}
                              </Badge>
                            ),
                          )}
                        </dd>
                      </div>
                    )}
                    {paymentProjectDetails?.summary && (
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">
                          Project goals and details
                        </dt>
                        <dd className="mt-1 whitespace-pre-line leading-5">
                          {paymentProjectDetails.summary}
                        </dd>
                      </div>
                    )}
                    {paymentProject && (
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Project status
                        </dt>
                        <dd className="mt-1 font-medium">
                          {projectLabels[effectiveWorkflowStage(paymentProject)] ??
                            paymentProject.status}
                        </dd>
                      </div>
                    )}
                    {paymentProject && (
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Target completion
                        </dt>
                        <dd className="mt-1 font-medium">
                          {date(paymentProject.due_date)}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Invoice due
                      </dt>
                      <dd className="mt-1 font-medium">
                        <InvoiceDueDate invoice={payingInvoice} />
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Service total</span>
                    <span className="font-medium">
                      {currency.format(payingInvoice.amount_cents / 100)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 text-muted-foreground">
                    <span>Payments received</span>
                    <span>
                      −
                      {currency.format(
                        (payingInvoice.payments ?? []).reduce(
                          (total, payment) => total + payment.amount_cents,
                          0,
                        ) / 100,
                      )}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 border-t pt-2 text-base font-bold text-foreground">
                    <span>Remaining balance</span>
                    <span>
                      {currency.format(
                        invoiceTotalCents(
                          paymentRemainingCents,
                          invoiceTaxRatePercent,
                        ) / 100,
                      )}
                    </span>
                  </div>
              {paymentClientSecret && stripePromise ? (
                <div className="border-t pt-3">
                  <Elements
                    stripe={stripePromise}
                    options={{ clientSecret: paymentClientSecret }}
                  >
                    <InvoicePaymentElementForm
                      invoiceId={payingInvoice.id}
                      totalCents={paymentTotalCents ?? paymentTotalBeforeCheckoutCents ?? 0}
                      onPendingChange={setPaymentPending}
                      onCancel={() => {
                        setPaymentClientSecret(null)
                        setPaymentTotalCents(null)
                      }}
                      onComplete={(message) => {
                        setPaymentNotice(message)
                        setPayingInvoice(null)
                        setPaymentAmount("")
                        setPaymentClientSecret(null)
                        setPaymentTotalCents(null)
                        router.refresh()
                      }}
                    />
                  </Elements>
                </div>
              ) : (
                <form
                  onSubmit={beginInvoicePayment}
                  className="flex flex-col gap-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 sm:flex-1">
                      <Label
                        htmlFor="invoice-payment-amount"
                        className="text-xs text-muted-foreground"
                      >
                        Payment amount (including tax)
                      </Label>
                      <Input
                        id="invoice-payment-amount"
                        type="number"
                        min={invoiceTotalCents(50, invoiceTaxRatePercent) / 100}
                        max={
                          invoiceTotalCents(
                            paymentRemainingCents,
                            invoiceTaxRatePercent,
                          ) / 100
                        }
                        step="0.01"
                        inputMode="decimal"
                        required
                        value={paymentAmount}
                        disabled={paymentPending}
                        className="mt-1 h-9"
                        onChange={(event) => setPaymentAmount(event.target.value)}
                      />
                    </div>
                    {paymentTotalBeforeCheckoutCents !== null && (
                      <p className="text-right text-xs text-muted-foreground sm:pb-2">
                        <span className="block">Includes {invoiceTaxRatePercent}% tax</span>
                        <span className="font-semibold text-foreground">
                          {currency.format(paymentTotalBeforeCheckoutCents / 100)} total
                        </span>
                      </p>
                    )}
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={paymentPending}
                      onClick={() => {
                        setPayingInvoice(null)
                        setPaymentAmount("")
                        setPaymentClientSecret(null)
                        setPaymentTotalCents(null)
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={paymentPending}>
                      {paymentPending
                        ? "Preparing secure payment…"
                        : "Continue to secure payment"}
                    </Button>
                  </div>
                </form>
              )}
            </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={requestOpen} onOpenChange={setRequestOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Start a project request</DialogTitle>
            <DialogDescription>
              Step {requestStep} of 3 · We&apos;ll use your answers to help your
              team prepare.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleRequestSubmit}
            className="flex flex-col gap-5"
          >
            {requestStep === 1 && (
              <div>
                <p className="mb-3 text-sm font-medium">
                  Which services are you looking for?
                </p>

                <div className="grid gap-2 sm:grid-cols-2">
                  {serviceOptions.map((service) => (
                    <label
                      key={service}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${
                        selectedServices.includes(service)
                          ? "border-primary bg-primary/5"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedServices.includes(service)}
                        onChange={() => toggleService(service)}
                        className="size-4 accent-primary"
                      />
                      {service}
                    </label>
                  ))}
                </div>

                {hasOtherService && (
                  <div className="mt-4 flex flex-col gap-2">
                    <Label htmlFor="other-service-description">
                      What do you need?
                    </Label>
                    <Textarea
                      id="other-service-description"
                      required
                      maxLength={maxOtherServiceDescriptionLength}
                      value={otherServiceDescription}
                      onChange={(event) =>
                        setOtherServiceDescription(event.target.value)
                      }
                      placeholder="Describe the service or help you need."
                    />
                    <p className="text-xs text-muted-foreground">
                      Up to {maxOtherServiceDescriptionLength} characters.
                    </p>
                  </div>
                )}
              </div>
            )}

            {requestStep === 2 && (
              <div className="flex flex-col gap-4">
                {hasMaintenanceService && (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="text-sm font-medium">
                      Do you already have a website created by Tsunami
                      Development?
                    </legend>
                    <div className="flex gap-4">
                      {(["yes", "no"] as const).map((answer) => (
                        <label
                          key={answer}
                          className="flex cursor-pointer items-center gap-2 text-sm"
                        >
                          <input
                            type="radio"
                            name="maintenance-website-created-by-tsunami"
                            value={answer}
                            required
                            checked={maintenanceWebsiteAnswer === answer}
                            onChange={() =>
                              setMaintenanceWebsiteAnswer(answer)
                            }
                            className="size-4 accent-primary"
                          />
                          {answer === "yes" ? "Yes" : "No"}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor="wizard-project-name">
                    What should we call this project?
                  </Label>
                  <Input
                    id="wizard-project-name"
                    required
                    maxLength={160}
                    value={projectName}
                    onChange={(event) => setProjectName(event.target.value)}
                    placeholder="Your Project Name"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="wizard-project-goals">
                    What are your goals?
                  </Label>
                  <Textarea
                    id="wizard-project-goals"
                    required
                    maxLength={maxProjectDescriptionLength}
                    value={projectDescription}
                    onChange={(event) =>
                      setProjectDescription(event.target.value)
                    }
                    placeholder="Tell us what you want to accomplish, who it is for, and any important requirements."
                  />
                </div>
              </div>
            )}

            {requestStep === 3 && (
              <div className="rounded-lg border bg-muted/30 p-4">
                <p className="text-sm font-semibold">Review your request</p>

                <dl className="mt-3 space-y-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Services</dt>
                    <dd className="font-medium">
                      {selectedServices.join(", ") || "Not specified"}
                    </dd>
                  </div>

                  {hasOtherService && (
                    <div>
                      <dt className="text-muted-foreground">What you need</dt>
                      <dd className="whitespace-pre-wrap font-medium">
                        {otherServiceDescription}
                      </dd>
                    </div>
                  )}

                  {hasMaintenanceService && (
                    <div>
                      <dt className="text-muted-foreground">
                        Website created by Tsunami Development
                      </dt>
                      <dd className="font-medium">
                        {maintenanceWebsiteAnswer === "yes" ? "Yes" : "No"}
                      </dd>
                    </div>
                  )}

                  <div>
                    <dt className="text-muted-foreground">Project</dt>
                    <dd className="font-medium">{projectName}</dd>
                  </div>

                  <div>
                    <dt className="text-muted-foreground">Goals</dt>
                    <dd className="whitespace-pre-wrap font-medium">
                      {projectDescription}
                    </dd>
                  </div>

                  <div>
                    <Label htmlFor="wizard-due-date">
                      Target date{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                    </Label>
                    <Input
                      id="wizard-due-date"
                      className="mt-2"
                      type="date"
                      value={projectDueDate}
                      onChange={(event) =>
                        setProjectDueDate(event.target.value)
                      }
                    />
                  </div>
                </dl>
              </div>
            )}

            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={requestPending || requestStep === 1}
                onClick={() =>
                  setRequestStep((current) => current - 1)
                }
              >
                Back
              </Button>

              {requestStep < 3 ? (
                <Button
                  type="button"
                  disabled={
                    (requestStep === 1 && selectedServices.length === 0) ||
                    (requestStep === 1 &&
                      hasOtherService &&
                      !otherServiceDescription.trim()) ||
                    (requestStep === 2 &&
                      (!projectName.trim() ||
                        !projectDescription.trim() ||
                        (hasMaintenanceService &&
                          !maintenanceWebsiteAnswer) ||
                        projectRequestDescription.length > 1000))
                  }
                  onClick={continueRequest}
                >
                  Continue
                </Button>
              ) : (
                <Button type="submit" disabled={requestPending}>
                  {requestPending ? "Submitting…" : "Submit project request"}
                </Button>
              )}
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <footer className="mx-auto flex w-full max-w-7xl items-center justify-between border-t px-4 py-6 text-xs text-muted-foreground sm:px-6 lg:px-8">
        <span>© {new Date().getFullYear()} Tsunami Development</span>
        <a href="/" className="transition hover:text-foreground">Back to website</a>
      </footer>

    </main>
  )
}

export function CustomerInvoicePaymentPage({
  profile,
  invoice,
  project,
  invoiceTaxRatePercent,
}: {
  profile: PortalProfile
  invoice: PortalInvoice
  project: PortalProject | null
  invoiceTaxRatePercent: number
}) {
  const router = useRouter()
  const [paymentAmount, setPaymentAmount] = useState(
    (
      invoiceTotalCents(invoiceRemainingCents(invoice), invoiceTaxRatePercent) /
      100
    ).toFixed(2),
  )
  const [paymentClientSecret, setPaymentClientSecret] = useState<string | null>(null)
  const [paymentTotalCents, setPaymentTotalCents] = useState<number | null>(null)
  const [paymentPending, setPaymentPending] = useState(false)
  const setPaymentNotice = useStatusNotice()

  useEffect(() => {
    const supabase = createClient()
    let refreshTimeout: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      refreshTimeout = setTimeout(() => router.refresh(), 200)
    }
    const channel = supabase
      .channel(`customer-invoice-${invoice.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoices",
          filter: `id=eq.${invoice.id}`,
        },
        refresh,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoice_payments",
          filter: `invoice_id=eq.${invoice.id}`,
        },
        refresh,
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Customer invoice realtime subscription failed:", error)
        }
      })

    return () => {
      if (refreshTimeout) clearTimeout(refreshTimeout)
      void supabase.removeChannel(channel)
    }
  }, [invoice.id, router])

  const paymentRemainingCents = invoiceRemainingCents(invoice)
  const paymentSubtotalCents = invoiceSubtotalFromTotalCents(
    Math.round(Number(paymentAmount) * 100),
    invoiceTaxRatePercent,
  )
  const paymentTotalBeforeCheckoutCents =
    Number.isSafeInteger(Math.round(Number(paymentAmount) * 100)) &&
    paymentSubtotalCents >= 50 &&
    paymentSubtotalCents <= paymentRemainingCents
      ? invoiceTotalCents(paymentSubtotalCents, invoiceTaxRatePercent)
      : null
  const paymentProjectDetails = project
    ? projectRequestDetails(project.description)
    : null

  async function beginPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const enteredPaymentTotalCents = Math.round(Number(paymentAmount) * 100)
    const amountCents = invoiceSubtotalFromTotalCents(
      enteredPaymentTotalCents,
      invoiceTaxRatePercent,
    )

    if (
      !stripePromise ||
      !Number.isSafeInteger(enteredPaymentTotalCents) ||
      enteredPaymentTotalCents < invoiceTotalCents(50, invoiceTaxRatePercent) ||
      enteredPaymentTotalCents > invoiceTotalCents(paymentRemainingCents, invoiceTaxRatePercent) ||
      amountCents < 50 ||
      amountCents > paymentRemainingCents
    ) {
      setPaymentNotice(
        !stripePromise
          ? "Card payments are not configured. Please try again later."
          : "Enter a valid payment amount up to the remaining balance.",
      )
      return
    }

    setPaymentPending(true)
    try {
      const response = await fetch(`/api/invoices/${invoice.id}/payment-intent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCents }),
      })
      const result = (await response.json().catch(() => null)) as {
        clientSecret?: unknown
        error?: unknown
        totalCents?: unknown
      } | null

      if (!response.ok || typeof result?.clientSecret !== "string") {
        setPaymentNotice(
          typeof result?.error === "string"
            ? result.error
            : "Unable to prepare secure payment. Please try again.",
        )
        return
      }

      setPaymentClientSecret(result.clientSecret)
      setPaymentTotalCents(
        typeof result.totalCents === "number"
          ? result.totalCents
          : paymentTotalBeforeCheckoutCents,
      )
    } catch {
      setPaymentNotice("Unable to connect to Stripe. Please try again.")
    } finally {
      setPaymentPending(false)
    }
  }

  function cancelPayment() {
    router.push("/portal")
  }

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <button
            type="button"
            onClick={() => router.push("/portal")}
            className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to portal
          </button>
          <span className="text-sm font-semibold">Tsunami Client Portal</span>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="sticky top-0 z-[100] isolate -mx-4 mb-6 flex flex-col gap-3 bg-muted px-4 py-3 sm:-mx-6 sm:px-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Invoice payment
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">
              Invoice {invoice.invoice_number}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Review your project details and submit a secure payment.
            </p>
          </div>
          <InvoiceStatusBadge status={invoiceDisplayStatus(invoice)} />
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
          <section className="relative z-10 rounded-xl border bg-background p-5 sm:p-6 lg:sticky lg:top-40 lg:self-start">
            <div className="border-b pb-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Project
              </p>
              <h2 className="mt-2 text-xl font-semibold">
                {project?.name ?? "Professional services"}
              </h2>
              {invoice.description &&
                invoice.description.trim().toLowerCase() !==
                  project?.name.trim().toLowerCase() && (
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {invoice.description}
                  </p>
                )}
            </div>

            <dl className="grid gap-4 py-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Billed to</dt>
                <dd className="mt-1 font-medium">
                  {profile.display_name || profile.company_name || profile.email || "Your account"}
                </dd>
              </div>
              {profile.company_name && (
                <div>
                  <dt className="text-xs text-muted-foreground">Company</dt>
                  <dd className="mt-1 font-medium">{profile.company_name}</dd>
                </div>
              )}
              {project && (
                <>
                  <div>
                    <dt className="text-xs text-muted-foreground">Project status</dt>
                    <dd className="mt-1 font-medium">
                      {projectLabels[effectiveWorkflowStage(project)] ?? project.status}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Target completion</dt>
                    <dd className="mt-1 font-medium">{date(project.due_date)}</dd>
                  </div>
                </>
              )}
              <div>
                <dt className="text-xs text-muted-foreground">Invoice due</dt>
                <dd className="mt-1 font-medium"><InvoiceDueDate invoice={invoice} /></dd>
              </div>
            </dl>

            {paymentProjectDetails?.services && (
              <div className="border-t pt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Requested services
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {serviceTags(paymentProjectDetails.services).map((service) => (
                    <Badge key={service} variant="outline" className="font-normal text-muted-foreground">
                      {service}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
            {paymentProjectDetails?.summary && (
              <div className="border-t pt-5 mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Project goals and details
                </p>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                  {paymentProjectDetails.summary}
                </p>
              </div>
            )}
            <p className="mt-5 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-xs leading-5 text-amber-900">
              After payment is submitted, admin approval is required before raw
              files can be released. Access may take 1–3 business days.
            </p>
          </section>

          <section className="h-fit rounded-xl border bg-background p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b pb-4">
              <h2 className="font-semibold">Payment summary</h2>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        aria-label="Payment security information"
                        className="rounded-sm outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <LockKeyhole aria-hidden="true" className="size-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>
                      <span>
                        Secured with Stripe Checkout. {" "}
                        <a
                          href="https://stripe.com"
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-primary underline underline-offset-2"
                        >
                          Learn more at Stripe
                        </a>
                      </span>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
                <span>Secure checkout</span>
                <span aria-hidden="true">·</span>
                <a
                  href="https://stripe.com"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-primary hover:underline"
                >
                  Stripe
                </a>
              </div>
            </div>
            <dl className="space-y-3 py-4 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Service total</dt>
                <dd>{currency.format(invoice.amount_cents / 100)}</dd>
              </div>
              <div className="flex justify-between gap-4 text-muted-foreground">
                <dt>Sales tax ({invoiceTaxRatePercent}%)</dt>
                <dd>
                  {currency.format(
                    invoiceTaxCents(invoice.amount_cents, invoiceTaxRatePercent) / 100,
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t pt-3 font-semibold">
                <dt>Total with tax</dt>
                <dd>
                  {currency.format(
                    invoiceTotalCents(invoice.amount_cents, invoiceTaxRatePercent) / 100,
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 text-muted-foreground">
                <dt>Payments received</dt>
                <dd>
                  {currency.format(
                    (invoice.payments ?? []).reduce((total, payment) => total + payment.amount_cents, 0) / 100,
                  )}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t bg-muted/40 px-3 py-3 text-base font-bold">
                <dt>Remaining balance</dt>
                <dd>{currency.format(invoiceTotalCents(paymentRemainingCents, invoiceTaxRatePercent) / 100)}</dd>
              </div>
            </dl>

            {invoiceCanBePaid(invoice) ? (
              paymentClientSecret && stripePromise ? (
                <Elements stripe={stripePromise} options={{ clientSecret: paymentClientSecret }}>
                  <InvoicePaymentElementForm
                    invoiceId={invoice.id}
                    totalCents={paymentTotalCents ?? paymentTotalBeforeCheckoutCents ?? 0}
                    onPendingChange={setPaymentPending}
                    onCancel={() => {
                      setPaymentClientSecret(null)
                      setPaymentTotalCents(null)
                    }}
                    onComplete={(message) => {
                      setPaymentNotice(message)
                      router.push("/portal?payment=success")
                    }}
                  />
                </Elements>
              ) : (
                <form onSubmit={beginPayment} className="space-y-4 border-t pt-4">
                  <div>
                    <Label htmlFor="invoice-page-payment-amount" className="text-sm">
                      Payment amount (including tax)
                    </Label>
                    <Input
                      id="invoice-page-payment-amount"
                      type="number"
                      min={invoiceTotalCents(50, invoiceTaxRatePercent) / 100}
                      max={invoiceTotalCents(paymentRemainingCents, invoiceTaxRatePercent) / 100}
                      step="0.01"
                      inputMode="decimal"
                      required
                      value={paymentAmount}
                      disabled={paymentPending}
                      className="mt-1.5"
                      onChange={(event) => setPaymentAmount(event.target.value)}
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" disabled={paymentPending} onClick={cancelPayment}>
                      Cancel
                    </Button>
                    <Button type="submit" disabled={paymentPending}>
                      {paymentPending ? "Preparing secure payment…" : "Continue to secure payment"}
                    </Button>
                  </div>
                </form>
              )
            ) : (
              <p className="border-t pt-4 text-sm font-medium text-emerald-700">
                This invoice has been paid.
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  )
}

export function CustomerProjectPage({
  profile,
  project: initialProject,
  projectInvoice,
  reviewSubmissions,
}: {
  profile: PortalProfile
  project: PortalProject
  projectInvoice: PortalInvoice | null
  reviewSubmissions: PortalReviewSubmission[]
}) {
  const router = useRouter()
  const [project, setProject] = useState(initialProject)
  const [projectName, setProjectName] = useState(initialProject.name)
  const [projectDescription, setProjectDescription] = useState(
    initialProject.description,
  )
  const [projectDueDate, setProjectDueDate] = useState(
    initialProject.due_date ?? "",
  )
  const [menuOpen, setMenuOpen] = useState(false)
  const setNotice = useStatusNotice()
  const [pending, setPending] = useState(false)
  const activeReviewSubmission = reviewSubmissions.find(
    (submission) => submission.status === "pending",
  )
  const isCompleted =
    project.status === "complete" || project.workflow_stage === "finished"
  const completionStatus = isCompleted
    ? completionTiming(project.due_date, project.completed_at)
    : null

  async function signOut() {
    await createClient().auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  useEffect(() => {
    const client = createClient()
    let updateTimeout: ReturnType<typeof setTimeout> | undefined
    const refreshProject = () => {
      if (updateTimeout) clearTimeout(updateTimeout)
      updateTimeout = setTimeout(async () => {
        const { data, error } = await client
          .from("projects")
          .select(
            "id,name,description,status,due_date,updated_at,completed_at,workflow_stage,approval_status,assigned_team",
          )
          .eq("id", initialProject.id)
          .eq("user_id", profile.id)
          .maybeSingle()

        if (error) {
          console.error("Unable to refresh the customer project:", error)
          return
        }
        if (data) setProject(normalizePortalProject(data))
      }, 150)
    }
    const channel = client
      .channel(`customer-project-${initialProject.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "projects",
          filter: `id=eq.${initialProject.id}`,
        },
        refreshProject,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "project_review_submissions",
          filter: `project_id=eq.${initialProject.id}`,
        },
        () => router.refresh(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoices",
          filter: `id=eq.${projectInvoice?.id ?? "00000000-0000-0000-0000-000000000000"}`,
        },
        () => router.refresh(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invoice_payments",
          filter: `invoice_id=eq.${projectInvoice?.id ?? "00000000-0000-0000-0000-000000000000"}`,
        },
        () => router.refresh(),
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Customer project realtime subscription failed:", error)
        }
      })
    const progressPoll = window.setInterval(refreshProject, 5000)

    return () => {
      if (updateTimeout) clearTimeout(updateTimeout)
      window.clearInterval(progressPoll)
      void client.removeChannel(channel)
    }
  }, [initialProject.id, profile.id, projectInvoice?.id, router])

  const canEdit = project.status === "planning"

  async function saveProjectDetails(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault()
    if (!canEdit) return

    setPending(true)
    setNotice("")

    try {
      const response = await fetch(`/api/portal/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim(),
          description: projectDescription,
          dueDate: projectDueDate || null,
        }),
      })

      const result = (await response.json().catch(() => null)) as {
        project?: PortalProject
        error?: string
      } | null

      if (!response.ok || !result?.project) {
        setNotice(
          result?.error ?? "Couldn’t update this project. Please try again.",
        )
        return
      }

      setProject(result.project)
      setProjectName(result.project.name)
      setProjectDescription(result.project.description)
      setProjectDueDate(result.project.due_date ?? "")
      setNotice("Project details updated.")
    } catch {
      setNotice("Couldn’t update this project. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-foreground">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => router.push("/portal")}
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami{" "}
              <span className="font-normal text-muted-foreground">
                Client portal
              </span>
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-label="Open account menu"
              onClick={() => setMenuOpen((current) => !current)}
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-2 py-1.5 text-sm font-medium hover:bg-slate-50"
            >
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-blue-50 text-primary">
                <UserCircle aria-hidden="true" className="size-5" />
              </span>
              <span className="hidden max-w-48 truncate font-medium text-slate-700 sm:inline">
                {profile.display_name || profile.email || "Client"}
              </span>
              <ChevronDown
                aria-hidden="true"
                className="size-4 text-slate-500"
              />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-12 z-20 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                <div className="border-b border-slate-200 px-3 py-2">
                  <p className="truncate text-sm font-medium">
                    {profile.display_name || "Client account"}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {profile.email}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => router.push("/account/settings")}
                  className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  Account settings
                </button>

                <button
                  type="button"
                  onClick={signOut}
                  className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                >
                  <LogOut aria-hidden="true" className="size-4" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <button
          type="button"
          onClick={() => router.push("/portal")}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition-colors hover:text-primary"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          All projects
        </button>

        <section className="mt-5 border-b border-slate-200 pb-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
                Project overview
              </p>
              <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
                {project.name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
                Follow your project&apos;s progress, review important details,
                and keep in touch with your Tsunami team.
              </p>
            </div>

            <Badge
              className={`w-fit shrink-0 px-3 py-1.5 text-sm font-medium ${
                projectStatusClasses[project.status] ??
                "border-slate-200 bg-slate-100 text-slate-700"
              }`}
            >
              {projectLabels[project.status] ?? project.status}
            </Badge>
          </div>

          <div className={`mt-6 grid overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm ${isCompleted ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            {!isCompleted && <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3.5 sm:border-b-0 sm:border-r">
              <CalendarDays
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Target date
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-800">
                  {date(project.due_date)}
                </p>
              </div>
            </div>}
            <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3.5 sm:border-b-0 sm:border-r">
              <BriefcaseBusiness
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  Project team
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-800">
                  {project.assigned_team || "Not assigned yet"}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 px-4 py-3.5">
              {isCompleted ? (
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-emerald-600"
                />
              ) : (
                <Clock3
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">
                  {isCompleted ? "Completed" : "Last updated"}
                </p>
                <p className="mt-1 truncate text-sm font-semibold text-slate-800">
                  {dateTime(isCompleted ? project.completed_at : project.updated_at)}
                </p>
                {completionStatus && (
                  <p className={`mt-1 text-xs font-semibold ${completionStatus.className}`}>
                    {completionStatus.label}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {effectiveWorkflowStage(project) === "payment" && projectInvoice && (
          <section className="mt-6 flex flex-col gap-3 rounded-lg border border-blue-100 bg-blue-50/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                Payment invoice
              </p>
              <p className="mt-1 truncate text-sm font-medium text-slate-800">
                Invoice {projectInvoice.invoice_number} · {invoiceLabels[invoiceDisplayStatus(projectInvoice)] ?? invoiceDisplayStatus(projectInvoice)}
              </p>
            </div>
            {invoiceCanBePaid(projectInvoice) ? (
              <Button
                type="button"
                size="sm"
                className="w-full shrink-0 sm:w-auto"
                onClick={() => router.push(`/portal/invoices/${projectInvoice.id}`)}
              >
                View invoice and pay
              </Button>
            ) : (
              <span className="text-sm font-medium text-emerald-700">
                Invoice paid
              </span>
            )}
          </section>
        )}

        {(activeReviewSubmission ||
          (project.workflow_stage === "review" && project.review_attachment_name)) && (
          <section className="mt-6 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg bg-white text-amber-700 shadow-sm">
                <Eye aria-hidden="true" className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  Review materials are ready
                </p>
                <p className="mt-1 text-sm leading-5 text-slate-600">
                  Open the review page to view the latest files and share your feedback.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => router.push(`/portal/projects/${project.id}/review`)}
            >
              Review materials
              <ArrowUpRight aria-hidden="true" data-icon="inline-end" />
            </Button>
          </section>
        )}

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(20rem,0.92fr)] lg:gap-8">
          <div className="flex min-w-0 flex-col gap-6">
            {!isCompleted && <Card className="overflow-hidden border-slate-200 shadow-sm">
              <CardHeader className="border-b border-slate-100 bg-white px-5 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-lg">Project details</CardTitle>
                    <CardDescription className="mt-1">
                      {canEdit
                        ? "Keep your project information up to date."
                        : "Your team has started work, so these details are locked."}
                    </CardDescription>
                  </div>
                  {canEdit ? (
                    <Badge
                      variant="outline"
                      className="border-blue-200 bg-blue-50 text-blue-700"
                    >
                      Editable
                    </Badge>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <LockKeyhole aria-hidden="true" className="size-3.5" />
                      Locked
                    </span>
                  )}
                </div>
              </CardHeader>

              <CardContent className="px-5 py-5 sm:px-6">
                {canEdit ? (
                  <form
                    onSubmit={saveProjectDetails}
                    className="flex flex-col gap-5"
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label htmlFor="project-name">Project name</Label>
                        <Input
                          id="project-name"
                          required
                          maxLength={160}
                          value={projectName}
                          onChange={(event) =>
                            setProjectName(event.target.value)
                          }
                        />
                      </div>

                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label htmlFor="project-description">
                          Project goals and details
                        </Label>
                        <Textarea
                          id="project-description"
                          maxLength={1000}
                          value={projectDescription}
                          onChange={(event) =>
                            setProjectDescription(event.target.value)
                          }
                          placeholder="Share your goals, requirements, or any context that will help the team."
                          className="min-h-32 resize-y"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="project-due-date">Target date</Label>
                        <Input
                          id="project-due-date"
                          type="date"
                          value={projectDueDate}
                          onChange={(event) =>
                            setProjectDueDate(event.target.value)
                          }
                        />
                      </div>
                    </div>

                    <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-xs leading-5 text-slate-500">
                        You can edit these details until work begins.
                      </p>
                      <Button type="submit" disabled={pending}>
                        {pending ? "Saving changes…" : "Save changes"}
                      </Button>
                    </div>
                  </form>
                ) : (
                  <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Project name
                      </dt>
                      <dd className="mt-1.5 text-sm font-semibold text-slate-900">
                        {project.name}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Goals and details
                      </dt>
                      <dd className="mt-1.5 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                        {project.description || "No project details provided."}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        Target date
                      </dt>
                      <dd className="mt-1.5 text-sm font-semibold text-slate-900">
                        {date(project.due_date)}
                      </dd>
                    </div>
                    {project.assigned_team && (
                      <div>
                        <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                          Assigned team
                        </dt>
                        <dd className="mt-1.5 text-sm font-semibold text-slate-900">
                          {project.assigned_team}
                        </dd>
                      </div>
                    )}
                  </dl>
                )}
              </CardContent>
            </Card>}

            <ProjectProgressBar
              project={project}
              clientName={profile.display_name || "You"}
              showMessages={false}
              showStatusUpdates
            />
          </div>

          <ProjectMessages
            project={project}
            clientName={profile.display_name || "You"}
          />
        </div>
      </div>
    </main>
  )
}

export function CustomerReviewPage({
  project,
  reviewSubmissions,
}: {
  project: PortalProject
  reviewSubmissions: PortalReviewSubmission[]
}) {
  const router = useRouter()
  const setNotice = useStatusNotice()
  const [reviewDecisionPending, setReviewDecisionPending] = useState(false)
  const [reviewDeclineReason, setReviewDeclineReason] = useState("")
  const [reviewFileUrls, setReviewFileUrls] = useState<Record<string, string>>({})
  const [reviewAttachmentUrl, setReviewAttachmentUrl] = useState<string | null>(null)
  const activeReviewSubmission = reviewSubmissions.find(
    (submission) => submission.status === "pending",
  )

  useEffect(() => {
    let active = true
    const files = reviewSubmissions.flatMap((submission) => submission.project_review_files)
    if (!files.length) {
      setReviewFileUrls({})
      return
    }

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
        setReviewFileUrls(
          Object.fromEntries(
            entries.filter(
              (entry): entry is readonly [string, string] => Boolean(entry),
            ),
          ),
        )
      }
    })

    return () => {
      active = false
    }
  }, [reviewSubmissions])

  useEffect(() => {
    let active = true
    if (!project.review_attachment_path) {
      setReviewAttachmentUrl(null)
      return
    }

    void createClient()
      .storage
      .from("project-attachments")
      .createSignedUrl(project.review_attachment_path, 3600)
      .then(({ data }) => {
        if (active) setReviewAttachmentUrl(data?.signedUrl ?? null)
      })

    return () => {
      active = false
    }
  }, [project.review_attachment_path])

  async function respondToReview(
    decision: "approved" | "declined" | "needs_details",
  ) {
    if (decision !== "approved" && !reviewDeclineReason.trim()) return

    setReviewDecisionPending(true)
    try {
      const response = await fetch(`/api/portal/projects/${project.id}/review-response`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          submissionId: activeReviewSubmission?.id,
          reason: reviewDeclineReason.trim(),
        }),
      })
      const result = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) {
        setNotice(result?.error ?? "The review decision could not be saved.")
        return
      }
      setNotice(
        decision === "approved"
          ? "Review materials approved."
          : decision === "needs_details"
            ? "Your questions were sent to the project team."
            : "Review materials denied.",
      )
      router.refresh()
    } catch {
      setNotice("The review decision could not be saved.")
    } finally {
      setReviewDecisionPending(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 text-foreground">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => router.push(`/portal/projects/${project.id}`)}
            className="flex items-center gap-3 font-semibold"
          >
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>
              Tsunami <span className="font-normal text-muted-foreground">Client portal</span>
            </span>
          </button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/portal/projects/${project.id}`)}
          >
            <ArrowLeft aria-hidden="true" data-icon="inline-start" />
            Back to project
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 pb-10 pt-6 sm:px-6 lg:px-8 lg:pt-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Project review
        </p>
        <div className="mt-2 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
              Review materials
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {activeReviewSubmission
                ? `Revision ${activeReviewSubmission.revision} is awaiting your review.`
                : "Review the latest project materials and your previous submissions."}
            </p>
          </div>
          <Badge className="w-fit border-amber-200 bg-amber-50 text-amber-800">
            {activeReviewSubmission ? "Awaiting your review" : "Review history"}
          </Badge>
        </div>

        <Card className="mt-6 border-amber-200 bg-amber-50/60 shadow-sm">
          <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
            {reviewSubmissions.length > 0 ? (
              <ReviewSubmissionGallery
                submissions={reviewSubmissions}
                fileUrls={reviewFileUrls}
              />
            ) : reviewAttachmentUrl ? (
              <a
                href={reviewAttachmentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-fit items-center gap-2 text-sm font-medium text-primary hover:underline"
              >
                <FileText aria-hidden="true" className="size-4" />
                Open {project.review_attachment_name ?? "review file"}
                <ArrowUpRight aria-hidden="true" className="size-4" />
              </a>
            ) : (
              <p className="text-sm text-slate-600">The review file is loading…</p>
            )}

            {(activeReviewSubmission?.status === "pending" ||
              (!reviewSubmissions.length && project.customer_review_status === "pending")) && (
              <div className="flex flex-col gap-3 border-t border-amber-200 pt-3">
                <p className="text-sm font-medium text-slate-800">
                  Approve the materials, request more details, or deny the submission.
                </p>
                <Textarea
                  value={reviewDeclineReason}
                  onChange={(event) => setReviewDeclineReason(event.target.value)}
                  maxLength={2000}
                  placeholder="Optional for approval. Required for more details or denial."
                  className="min-h-24 resize-y bg-white"
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={reviewDecisionPending}
                    onClick={() => void respondToReview("approved")}
                  >
                    Approve materials
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={reviewDecisionPending || !reviewDeclineReason.trim()}
                    onClick={() => void respondToReview("needs_details")}
                  >
                    Request more details
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={reviewDecisionPending || !reviewDeclineReason.trim()}
                    onClick={() => void respondToReview("declined")}
                  >
                    Deny submission
                  </Button>
                </div>
              </div>
            )}

            {project.customer_review_status === "approved" && (
              <p className="text-sm font-medium text-emerald-700">You approved these materials.</p>
            )}
            {project.customer_review_status === "declined" && !activeReviewSubmission && (
              <p className="text-sm text-slate-700">
                Denied: {project.customer_review_reason}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  )
}

function ReviewSubmissionGallery({
  submissions,
  fileUrls,
}: {
  submissions: PortalReviewSubmission[]
  fileUrls: Record<string, string>
}) {
  const [activeFileIndex, setActiveFileIndex] = useState(0)
  const [previewOpen, setPreviewOpen] = useState(false)
  const submission =
    submissions.find((item) => item.status === "pending") ?? submissions[0]
  const files = submission?.project_review_files ?? []
  const file = files[activeFileIndex] ?? files[0]
  const fileUrl = file ? fileUrls[file.id] : null

  if (!submission || !files.length) {
    return <p className="text-sm text-slate-600">Review files are loading…</p>
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span className="font-medium">Revision {submission.revision}</span>
        <span>
          {submission.status === "pending"
            ? "Awaiting your review"
            : submission.status === "needs_details"
              ? "More details requested"
              : submission.status === "approved"
                ? "Approved"
                : "Denied"}
        </span>
      </div>

      <div className="mx-auto h-[200px] w-full max-w-[650px] overflow-hidden rounded-lg border border-amber-200 bg-slate-100 sm:h-[250px] lg:h-[280px]">
        {!fileUrl ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            File preview is loading…
          </div>
        ) : file.mime_type === "video/mp4" ? (
          <video
            key={file.id}
            src={fileUrl}
            controls
            preload="metadata"
            className="h-full w-full object-contain bg-slate-900"
            aria-label={file.original_filename}
          />
        ) : (
          <button
            type="button"
            className="group relative block h-full w-full cursor-zoom-in"
            onClick={() => setPreviewOpen(true)}
            aria-label={`Enlarge ${file.original_filename}`}
          >
            <img
              src={fileUrl}
              alt={file.original_filename}
              className="h-full w-full object-contain"
            />
            <span className="absolute right-3 top-3 inline-flex size-9 items-center justify-center rounded-full bg-black/60 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <Maximize2 aria-hidden="true" className="size-4" />
            </span>
          </button>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-[650px] items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={files.length < 2}
          onClick={() => setActiveFileIndex((index) => (index - 1 + files.length) % files.length)}
          aria-label="Previous review file"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>
        <p className="min-w-0 truncate text-center text-xs text-slate-600">
          {file.original_filename} · {activeFileIndex + 1} of {files.length}
        </p>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={files.length < 2}
          onClick={() => setActiveFileIndex((index) => (index + 1) % files.length)}
          aria-label="Next review file"
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="mx-auto h-8 w-full px-3 text-xs text-slate-600 sm:w-auto"
        onClick={() => setPreviewOpen(true)}
      >
        <Maximize2 aria-hidden="true" data-icon="inline-start" />
        View Full Gallery
      </Button>

      {submissions.length > 1 && (
        <div className="mx-auto w-full max-w-[650px] rounded-md border-t border-amber-200 pt-2 text-xs text-slate-600">
          <p className="font-medium">Previous submissions</p>
          <ul className="mt-0.5 space-y-0.5">
            {submissions.slice(1).map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span>Revision {item.revision}</span>
                <span className="capitalize">{item.status.replaceAll("_", " ")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {submission.decision_notes && (
        <p className="whitespace-pre-wrap rounded-md bg-white px-3 py-2 text-xs text-slate-600">
          Your notes: {submission.decision_notes}
        </p>
      )}
      {submission.admin_response && (
        <p className="whitespace-pre-wrap rounded-md bg-blue-50 px-3 py-2 text-xs text-blue-900">
          Team response: {submission.admin_response}
        </p>
      )}

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="h-[calc(100vh-1rem)] max-h-none w-[calc(100vw-1rem)] max-w-none border-slate-700 bg-slate-950 p-3 text-white sm:rounded-xl sm:p-5">
          <DialogHeader>
            <DialogTitle className="truncate pr-8 text-left text-sm text-white">
              {file.original_filename}
            </DialogTitle>
            <DialogDescription className="text-left text-slate-400">
              {activeFileIndex + 1} of {files.length}
            </DialogDescription>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={files.length < 2}
              onClick={() => setActiveFileIndex((index) => (index - 1 + files.length) % files.length)}
              aria-label="Previous full-size review file"
              className="shrink-0 border-slate-700 bg-slate-900 text-white hover:bg-slate-800 hover:text-white"
            >
              <ChevronLeft aria-hidden="true" className="size-5" />
            </Button>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-md bg-slate-900">
              {fileUrl && file.mime_type === "video/mp4" ? (
                <video
                  key={`full-${file.id}`}
                  src={fileUrl}
                  controls
                  className="max-h-full max-w-full object-contain"
                  aria-label={file.original_filename}
                />
              ) : fileUrl ? (
                <img
                  src={fileUrl}
                  alt={file.original_filename}
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <p className="text-sm text-slate-400">File preview is loading…</p>
              )}
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={files.length < 2}
              onClick={() => setActiveFileIndex((index) => (index + 1) % files.length)}
              aria-label="Next full-size review file"
              className="shrink-0 border-slate-700 bg-slate-900 text-white hover:bg-slate-800 hover:text-white"
            >
              <ChevronRight aria-hidden="true" className="size-5" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function AccountSettings({
  name,
  company,
  email,
  saving,
  setName,
  setCompany,
  saveProfile,
  back,
}: {
  name: string
  company: string
  email: string | null
  saving: boolean
  setName: (value: string) => void
  setCompany: (value: string) => void
  saveProfile: (event: React.FormEvent<HTMLFormElement>) => Promise<void>
  back: () => void
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-6">
        <button
          type="button"
          onClick={back}
          className="text-sm font-medium text-primary hover:underline"
        >
          ← Back to client home
        </button>

        <h1 className="mt-4 text-3xl font-semibold tracking-tight">
          Account settings
        </h1>
        <p className="mt-2 text-muted-foreground">
          Manage the contact details your Tsunami team uses to reach you.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile details</CardTitle>
          <CardDescription>
            Your email address is managed through sign-in.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={saveProfile} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="client-name">Name</Label>
              <Input
                id="client-name"
                maxLength={100}
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="client-company">Company</Label>
              <Input
                id="client-company"
                maxLength={160}
                value={company}
                onChange={(event) => setCompany(event.target.value)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="client-email">Email</Label>
              <Input id="client-email" readOnly value={email ?? ""} />
            </div>

            <Button type="submit" variant="outline" disabled={saving}>
              {saving ? "Saving…" : "Save account details"}
            </Button>
          </form>
        </CardContent>
      </Card>
      <PasskeySettings />
    </div>
  )
}

function ProjectProgressBar({
  project,
  clientName,
  showMessages,
  showStatusUpdates,
  compact = false,
}: {
  project: PortalProject
  clientName: string
  showMessages: boolean
  showStatusUpdates: boolean
  compact?: boolean
}) {
  const currentStage = projectStageIndex(project)
  const stages = projectStages(project)
  const reviewDeclined =
    project.workflow_stage === "review" &&
    project.customer_review_status === "declined"
  const progressPercent =
    stages.length > 1
      ? Math.round((currentStage / (stages.length - 1)) * 100)
      : 100

  const [updates, setUpdates] = useState<PortalProjectUpdate[]>([])
  const [attachmentUrls, setAttachmentUrls] = useState<
    Record<string, string>
  >({})
  const [responseProjectId, setResponseProjectId] = useState("")
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [showAllStatusUpdates, setShowAllStatusUpdates] = useState(false)
  const [showAllStages, setShowAllStages] = useState(false)
  const [updatesVersion, setUpdatesVersion] = useState(0)

  useEffect(() => {
    if (!showMessages && !showStatusUpdates) return

    const client = createClient()
    let updateTimeout: ReturnType<typeof setTimeout> | undefined
    const refreshUpdates = () => {
      if (updateTimeout) clearTimeout(updateTimeout)
      updateTimeout = setTimeout(
        () => setUpdatesVersion((version) => version + 1),
        150,
      )
    }
    const channel = client
      .channel(`customer-project-updates-${project.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "project_updates",
          filter: `project_id=eq.${project.id}`,
        },
        refreshUpdates,
      )
      .subscribe((status, error) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Project updates realtime subscription failed:", error)
        }
      })

    return () => {
      if (updateTimeout) clearTimeout(updateTimeout)
      void client.removeChannel(channel)
    }
  }, [project.id, showMessages, showStatusUpdates])

  useEffect(() => {
    let active = true
    const client = createClient()

    async function loadUpdates() {
      if (!showMessages && !showStatusUpdates) {
        setLoading(false)
        return
      }

      setLoading(true)
      setLoadError(false)
      setUpdates([])
      setAttachmentUrls({})
      setResponseProjectId("")

      try {
        const { data, error } = await client
          .from("project_updates")
          .select(
            "id,project_id,update_type,title,message,attachment_path,attachment_name,created_at",
          )
          .eq("project_id", project.id)
          .order("created_at", { ascending: false })
          .limit(50)

        if (error) throw error

        const nextUpdates = (data ?? []) as PortalProjectUpdate[]

        const signedEntries = await Promise.all(
          nextUpdates
            .filter((update) => update.attachment_path)
            .map(async (update) => {
              const { data: signed } = await client.storage
                .from("project-attachments")
                .createSignedUrl(update.attachment_path!, 3600)

              return signed?.signedUrl
                ? ([update.id, signed.signedUrl] as const)
                : null
            }),
        )

        if (!active) return

        setUpdates([...nextUpdates].reverse())
        setShowAllStatusUpdates(false)

        setAttachmentUrls(
          Object.fromEntries(
            signedEntries.filter(
              (entry): entry is readonly [string, string] =>
                Boolean(entry),
            ),
          ),
        )

        setResponseProjectId(
          nextUpdates.find(
            (update) => update.update_type === "details_requested",
          )?.project_id ?? project.id,
        )
      } catch (error) {
        console.error("Unable to load project updates:", error)
        if (active) setLoadError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadUpdates()

    return () => {
      active = false
    }
  }, [project.id, showMessages, showStatusUpdates, updatesVersion])

  const statusUpdates = updates.filter(
    (update) =>
      update.update_type !== "client_response" &&
      update.update_type !== "details_requested" &&
      update.update_type !== "admin_message",
  )
  const chatMessages = updates.filter(
    (update) =>
      update.update_type === "client_response" ||
      update.update_type === "details_requested" ||
      update.update_type === "admin_message",
  )
  const visibleStatusUpdates = showAllStatusUpdates
    ? statusUpdates
    : statusUpdates.slice(-1)
  const currentStageName = stages[currentStage]
  const CurrentStageIcon =
    projectStageIcons[
      currentStageName as keyof typeof projectStageIcons
    ] ?? CircleHelp
  const stageList = (
    <ol
      id={`project-workflow-stages-${project.id}`}
      aria-label="Project workflow"
      className="flex flex-col"
    >
      {stages.map((stage, index) => {
        const isComplete = index < currentStage
        const isCurrent = index === currentStage
        const StageIcon =
          projectStageIcons[stage as keyof typeof projectStageIcons] ??
          CircleHelp

        return (
          <li
            key={stage}
            aria-current={isCurrent ? "step" : undefined}
            className="relative flex gap-3 pb-5 last:pb-0"
          >
            {index < stages.length - 1 && (
              <span
                aria-hidden="true"
                className={`absolute bottom-0 left-4 top-8 w-px ${
                  isComplete ? "bg-blue-300" : "bg-slate-200"
                }`}
              />
            )}

            <span
              className={`relative z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-full border ${
                isComplete
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : isCurrent
                    ? reviewDeclined
                      ? "border-red-500 bg-red-50 text-red-700 shadow-sm shadow-red-900/15"
                      : "border-primary bg-primary text-white shadow-sm shadow-blue-900/15"
                    : "border-slate-200 bg-white text-slate-400"
              }`}
            >
              {isComplete ? (
                <Check aria-hidden="true" className="size-4" />
              ) : isCurrent && reviewDeclined ? (
                <CircleAlert aria-hidden="true" className="size-4" />
              ) : (
                <StageIcon aria-hidden="true" className="size-4" />
              )}
            </span>

            <div className="min-w-0 pt-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p
                  className={`text-sm font-semibold ${
                    isCurrent
                    ? reviewDeclined
                      ? "text-red-700"
                      : "text-primary"
                      : isComplete
                        ? "text-slate-800"
                        : "text-slate-500"
                  }`}
                >
                  {stage}
                </p>
                <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                  {isComplete
                    ? "Complete"
                    : isCurrent
                      ? "Current"
                      : "Upcoming"}
                </span>
              </div>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                {reviewDeclined && stage === "Review materials"
                  ? "Team reviewing requested changes"
                  : projectStageDescriptions[stage]}
              </p>
            </div>
          </li>
        )
      })}
    </ol>
  )

  if (compact) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
        {reviewDeclined && (
          <div className="mb-3 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            Team reviewing requested changes
          </div>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-full ${
              reviewDeclined ? "bg-red-100 text-red-700" : "bg-blue-100 text-primary"
            }`}>
              {reviewDeclined ? (
                <CircleAlert aria-hidden="true" className="size-4" />
              ) : (
                <CurrentStageIcon aria-hidden="true" className="size-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Current step
              </p>
              <p className="truncate text-sm font-semibold text-slate-900">
                {currentStageName}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0 text-primary hover:bg-blue-50 hover:text-blue-800"
            aria-expanded={showAllStages}
            aria-controls={`project-workflow-stages-${project.id}`}
            onClick={() => setShowAllStages((current) => !current)}
          >
            {showAllStages ? "Hide steps" : "All steps"}
            <ChevronDown
              aria-hidden="true"
              className={`ml-1 size-4 transition-transform ${
                showAllStages ? "rotate-180" : ""
              }`}
            />
          </Button>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div
            role="progressbar"
            aria-label="Project workflow progress"
            aria-valuemin={0}
            aria-valuemax={stages.length - 1}
            aria-valuenow={currentStage}
            aria-valuetext={`Step ${currentStage + 1} of ${stages.length}`}
            className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-200"
          >
            <span
              className={`block h-full rounded-full ${reviewDeclined ? "bg-red-500" : "bg-primary"}`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="shrink-0 text-[11px] font-medium text-slate-500">
            Step {currentStage + 1} of {stages.length}
          </span>
        </div>
        <div
          hidden={!showAllStages}
          className="mt-4 border-t border-slate-200 pt-4"
        >
          {stageList}
        </div>
      </div>

    )
  }

  return (
    <Card className="overflow-hidden border-slate-200 shadow-sm">
      <CardHeader className="border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="text-lg">Project progress</CardTitle>
            <CardDescription className="mt-1">
              See what&apos;s complete and what comes next.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className="shrink-0 border-blue-200 bg-blue-50 text-blue-700"
          >
            Step {currentStage + 1} of {stages.length}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="px-5 py-5 sm:px-6">
        {reviewDeclined && (
          <div className="mb-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-900">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-red-700" />
            <div>
              <p className="text-sm font-semibold">Review paused</p>
              <p className="mt-1 text-sm leading-5 text-red-800">
                The team is reviewing your request and will make the requested changes before sending new materials.
              </p>
            </div>
          </div>
        )}
        {stageList}

        {showStatusUpdates && loading && (
          <div className="mt-6 space-y-2 border-t border-slate-100 pt-4">
            <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
            <div className="h-12 animate-pulse rounded-md bg-slate-50" />
          </div>
        )}

        {showStatusUpdates && !loading && loadError && (
          <p
            role="alert"
            className="mt-6 border-t border-slate-100 pt-4 text-sm text-rose-700"
          >
            Status history could not be loaded. Refresh the page to try again.
          </p>
        )}

        {showStatusUpdates &&
          !loading &&
          !loadError &&
          statusUpdates.length === 0 && (
          <div className="mt-6 flex items-start gap-3 border-t border-slate-100 pt-4">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <MessageCircle aria-hidden="true" className="size-4" />
            </span>
            <div>
              <p className="text-sm font-medium text-slate-800">
                No status updates yet
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Updates from your Tsunami team will appear here.
              </p>
            </div>
          </div>
        )}

        {showStatusUpdates &&
          !loading &&
          !loadError &&
          statusUpdates.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Latest update
              </p>
              {statusUpdates.length > 1 && (
                <span className="text-xs text-slate-500">
                  {statusUpdates.length} updates
                </span>
              )}
            </div>

            <div
              id="customer-status-update-list"
              className="mt-3 space-y-2"
            >
              {visibleStatusUpdates.map((update) => (
                <article
                  key={update.id}
                  className="border-l-2 border-primary/30 bg-slate-50 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <p className="text-sm font-semibold text-slate-800">
                      {update.title}
                    </p>
                    <time
                      dateTime={update.created_at}
                      className="text-xs text-slate-500"
                    >
                      {dateTime(update.created_at)}
                    </time>
                  </div>
                  {update.message && (
                    <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600">
                      {update.message}
                    </p>
                  )}
                </article>
              ))}
            </div>

            {statusUpdates.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="mt-2 h-9 px-2 text-primary hover:bg-blue-50 hover:text-blue-800"
                aria-expanded={showAllStatusUpdates}
                aria-controls="customer-status-update-list"
                onClick={() =>
                  setShowAllStatusUpdates((current) => !current)
                }
              >
                {showAllStatusUpdates
                  ? "Show latest status only"
                  : `View status history (${statusUpdates.length - 1} older)`}
                <ChevronDown
                  aria-hidden="true"
                  className={`ml-1 size-4 transition-transform ${
                    showAllStatusUpdates ? "rotate-180" : ""
                  }`}
                />
              </Button>
            )}
          </div>
        )}

        {showMessages && !loading && chatMessages.length > 0 && (
          <div className="mt-6 border-t border-slate-100 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Project messages
            </p>

            <div className="mt-3 space-y-4">
              {chatMessages.map((update) => {
                const isClientMessage = update.update_type === "client_response"
                const sender = isClientMessage ? clientName : "Tsunami Support"

                return (
                  <div
                    key={update.id}
                    className={`flex ${
                      isClientMessage ? "justify-end" : "justify-start"
                    }`}
                  >
                    <article
                      className={`max-w-[90%] border px-4 py-3 ${
                        isClientMessage
                          ? "rounded-xl rounded-br-sm border-blue-100 bg-blue-50"
                          : "rounded-xl rounded-bl-sm border-slate-200 bg-white"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                        <p className="text-xs font-semibold text-slate-800">
                          {sender}
                        </p>
                        <time
                          dateTime={update.created_at}
                          className="text-[10px] text-slate-500"
                        >
                          {dateTime(update.created_at)}
                        </time>
                      </div>
                      {update.title && update.title !== "Client response" && (
                        <p className="mt-1 text-xs font-medium text-slate-500">
                          {update.title}
                        </p>
                      )}
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                        {update.message}
                      </p>
                      {update.attachment_name &&
                        (attachmentUrls[update.id] ? (
                          <a
                            href={attachmentUrls[update.id]}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            Open attachment: {update.attachment_name}
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-3"
                            />
                          </a>
                        ) : (
                          <p className="mt-2 text-xs text-slate-500">
                            Attachment: {update.attachment_name}
                          </p>
                        ))}
                    </article>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {showMessages &&
          (project.status === "on_hold" ||
            project.workflow_stage === "needs_details" ||
            project.approval_status === "needs_details") &&
          responseProjectId && (
            <ProjectResponseComposer projectId={responseProjectId} />
          )}
      </CardContent>
    </Card>
  )
}

function ProjectMessages({
  project,
  clientName,
}: {
  project: PortalProject
  clientName: string
}) {
  const [updates, setUpdates] = useState<PortalProjectUpdate[]>([])
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>(
    {},
  )
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)

  const canMessage =
    project.workflow_stage !== "request_created" || project.status !== "planning"
  const isComplete =
    project.status === "complete" || project.workflow_stage === "finished"

  useEffect(() => {
    let active = true
    const client = createClient()

    async function loadMessages() {
      setLoading(true)
      setLoadError(false)
      setUpdates([])
      setAttachmentUrls({})

      try {
        const { data, error } = await client
          .from("project_updates")
          .select(
            "id,project_id,update_type,title,message,attachment_path,attachment_name,created_at",
          )
          .eq("project_id", project.id)
          .in("update_type", [
            "client_response",
            "details_requested",
            "admin_message",
          ])
          .order("created_at", { ascending: true })
          .limit(50)

        if (error) throw error

        const nextUpdates = (data ?? []) as PortalProjectUpdate[]
        const signedEntries = await Promise.all(
          nextUpdates
            .filter((update) => update.attachment_path)
            .map(async (update) => {
              const { data: signed } = await client.storage
                .from("project-attachments")
                .createSignedUrl(update.attachment_path!, 3600)

              return signed?.signedUrl
                ? ([update.id, signed.signedUrl] as const)
                : null
            }),
        )

        if (!active) return

        setUpdates(nextUpdates)
        setAttachmentUrls(
          Object.fromEntries(
            signedEntries.filter(
              (entry): entry is readonly [string, string] => Boolean(entry),
            ),
          ),
        )
      } catch (error) {
        console.error("Unable to load project messages:", error)
        if (active) setLoadError(true)
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadMessages()

    return () => {
      active = false
    }
  }, [project.id])

  return (
    <Card className="overflow-hidden border-slate-200 shadow-sm lg:sticky lg:top-6">
      <CardHeader className="border-b border-slate-100 px-5 py-4 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Project messages</CardTitle>
            <CardDescription className="mt-1">
              A direct conversation with your Tsunami team.
            </CardDescription>
          </div>
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-primary">
            <MessageCircle aria-hidden="true" className="size-4" />
          </span>
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div
          role="log"
          aria-label="Project conversation"
          aria-live="polite"
          className="max-h-[46vh] min-h-64 space-y-4 overflow-y-auto bg-slate-50/70 px-4 py-5 sm:px-5"
        >
          {loading ? (
            <div className="space-y-4" aria-label="Loading messages">
              <div className="h-16 w-4/5 animate-pulse rounded-lg bg-white" />
              <div className="ml-auto h-16 w-4/5 animate-pulse rounded-lg bg-blue-50" />
              <div className="h-16 w-3/5 animate-pulse rounded-lg bg-white" />
            </div>
          ) : loadError ? (
            <div
              role="alert"
              className="rounded-lg border border-rose-200 bg-white px-4 py-5 text-sm text-rose-700"
            >
              We couldn&apos;t load this conversation. Refresh the page to try
              again.
            </div>
          ) : updates.length > 0 ? (
            updates.map((update) => {
              const isClientMessage = update.update_type === "client_response"
              const sender = isClientMessage ? clientName : "Tsunami Support"

              return (
                <div
                  key={update.id}
                  className={`flex items-end gap-2 ${
                    isClientMessage ? "justify-end" : "justify-start"
                  }`}
                >
                  {!isClientMessage && (
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-white text-primary shadow-sm ring-1 ring-slate-200">
                      <Waves aria-hidden="true" className="size-3.5" />
                    </span>
                  )}
                  <article
                    className={`min-w-0 max-w-[88%] border px-3.5 py-3 sm:px-4 ${
                      isClientMessage
                        ? "rounded-xl rounded-br-sm border-blue-100 bg-blue-50"
                        : update.update_type === "details_requested"
                          ? "rounded-xl rounded-bl-sm border-amber-200 bg-amber-50"
                          : "rounded-xl rounded-bl-sm border-slate-200 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <p className="text-xs font-semibold text-slate-800">
                        {sender}
                      </p>
                      <time
                        dateTime={update.created_at}
                        className="text-[10px] text-slate-500"
                      >
                        {dateTime(update.created_at)}
                      </time>
                    </div>

                    {update.title && update.title !== "Client response" && (
                      <p className="mt-1 text-xs font-medium text-slate-500">
                        {update.title}
                      </p>
                    )}

                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
                      {update.message}
                    </p>

                    {update.attachment_name &&
                      (attachmentUrls[update.id] ? (
                        <a
                          href={attachmentUrls[update.id]}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          Open attachment: {update.attachment_name}
                          <ArrowUpRight
                            aria-hidden="true"
                            className="size-3"
                          />
                        </a>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">
                          Attachment: {update.attachment_name}
                        </p>
                      ))}
                  </article>
                  {isClientMessage && (
                    <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-blue-100 text-primary">
                      <UserCircle aria-hidden="true" className="size-4" />
                    </span>
                  )}
                </div>
              )
            })
          ) : (
            <div className="flex min-h-52 flex-col items-center justify-center px-4 text-center">
              <span className="inline-flex size-10 items-center justify-center rounded-full bg-white text-primary shadow-sm ring-1 ring-slate-200">
                <MessageCircle aria-hidden="true" className="size-5" />
              </span>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Start a conversation
              </p>
              <p className="mt-1 max-w-xs text-xs leading-5 text-slate-500">
                Your messages and replies from Tsunami Support will appear
                here.
              </p>
            </div>
          )}
        </div>

        {isComplete ? (
          <p className="flex items-center gap-2 border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-xs leading-5 text-emerald-800 sm:px-5">
            <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
            This project is complete, so messaging is closed.
          </p>
        ) : canMessage ? (
          <div className="border-t border-slate-200 bg-white p-4 sm:p-5">
            <ProjectResponseComposer projectId={project.id} />
          </div>
        ) : (
          <p className="flex items-center gap-2 border-t border-slate-200 bg-white px-4 py-3 text-xs leading-5 text-slate-500 sm:px-5">
            <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
            Messaging opens after your request is approved.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function ProjectResponseComposer({
  projectId,
}: {
  projectId: string
}) {
  const router = useRouter()
  const [message, setMessage] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const setNotice = useStatusNotice()
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function sendResponse(
    event: React.FormEvent<HTMLFormElement>,
  ) {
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

        if (error) {
          setNotice("The file could not be uploaded. Please try again.")
          return
        }
      }

      const response = await fetch(
        `/api/portal/projects/${projectId}/response`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: message.trim(),
            attachmentPath,
            attachmentName: file?.name ?? null,
          }),
        },
      )

      const result = (await response.json().catch(() => null)) as {
        error?: string
      } | null

      if (!response.ok) {
        setNotice(
          result?.error ??
            "Your response could not be sent. Please try again.",
        )
        return
      }

      setNotice("Message sent to Tsunami Support.")
      setMessage("")
      setFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ""

      router.refresh()
    } catch {
      setNotice("Your response could not be sent. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={sendResponse}
      className="space-y-3"
    >
      <Label htmlFor={`client-response-message-${projectId}`} className="sr-only">
        Message Tsunami Support
      </Label>
      <Textarea
        id={`client-response-message-${projectId}`}
        className="min-h-28 resize-y border-slate-200 bg-white leading-6 shadow-none focus-visible:ring-primary/20"
        required
        maxLength={2000}
        disabled={pending}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Write a message to your project team…"
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          ref={fileInputRef}
          id={`client-response-file-${projectId}`}
          className="peer sr-only"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
          disabled={pending}
          onChange={(event) =>
            setFile(event.target.files?.[0] ?? null)
          }
        />
          <Label
            htmlFor={`client-response-file-${projectId}`}
            className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2"
          >
            <Paperclip aria-hidden="true" className="size-3.5" />
            Attach a file
          </Label>
          {file && (
            <span className="inline-flex max-w-full items-center gap-2 text-xs text-slate-500">
              <FileText aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="max-w-40 truncate">{file.name}</span>
              <button
                type="button"
                disabled={pending}
                aria-label="Remove attachment"
                onClick={() => {
                  setFile(null)
                  if (fileInputRef.current) fileInputRef.current.value = ""
                }}
                className="inline-flex size-6 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </span>
          )}
        </div>

        <Button type="submit" className="w-full sm:w-auto" disabled={pending}>
          <Send aria-hidden="true" data-icon="inline-start" className="size-4" />
          {pending ? "Sending…" : "Send message"}
        </Button>
      </div>

    </form>
  )
}

function SummaryCard({
  icon,
  label,
  value,
  description,
}: {
  icon: React.ReactNode
  label: string
  value: string
  description: string
}) {
  return (
    <Card className="min-w-0">
      <CardContent className="flex items-start gap-4 p-4 sm:p-5">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">
          {icon}
        </span>

        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground sm:text-sm">
            {label}
          </p>
          <p className="mt-1 truncate text-xl font-semibold tracking-tight sm:text-2xl">
            {value}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function InvoicePaymentElementForm({
  invoiceId,
  totalCents,
  onPendingChange,
  onCancel,
  onComplete,
}: {
  invoiceId: string
  totalCents: number
  onPendingChange: (pending: boolean) => void
  onCancel: () => void
  onComplete: (message: string) => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function submitPayment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!stripe || !elements) return

    setSubmitting(true)
    onPendingChange(true)
    setErrorMessage(null)

    try {
      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/portal?payment=success`,
        },
        redirect: "if_required",
      })

      if (error) {
        setErrorMessage(error.message ?? "Your card payment could not be confirmed.")
        return
      }

      if (paymentIntent?.status === "succeeded") {
        const response = await fetch(
          `/api/invoices/${invoiceId}/payment-intent/confirm`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ paymentIntentId: paymentIntent.id }),
          },
        )
        const result = (await response.json().catch(() => null)) as {
          error?: unknown
          paymentConfirmed?: unknown
        } | null

        onComplete(
          response.ok && result?.paymentConfirmed === true
            ? "Payment received. Your invoice is up to date."
            : typeof result?.error === "string"
              ? `${result.error} Do not pay again; refresh shortly.`
              : "Payment received. Your invoice is updating; do not pay again.",
        )
        return
      }

      if (paymentIntent?.status === "processing") {
        onComplete(
          "Payment is processing. Your invoice will update when Stripe confirms it.",
        )
        return
      }

      setErrorMessage("Stripe has not confirmed this payment yet.")
    } catch {
      setErrorMessage("Unable to confirm the card payment. Please try again.")
    } finally {
      setSubmitting(false)
      onPendingChange(false)
    }
  }

  return (
    <form onSubmit={submitPayment} className="space-y-4">
      <p className="border-t pt-3 text-sm text-muted-foreground">
        Payment total including tax: {" "}
        <span className="font-semibold text-foreground">
          {currency.format(totalCents / 100)}
        </span>
      </p>
      <PaymentElement />
      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}
      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={submitting}
          onClick={onCancel}
        >
          Back
        </Button>
        <Button type="submit" disabled={!stripe || !elements || submitting}>
          {submitting
            ? "Processing payment…"
            : `Pay ${currency.format(totalCents / 100)}`}
        </Button>
      </div>
    </form>
  )
}

function InvoiceStatusBadge({ status }: { status: string }) {
  const statusClass = {
    paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
    overdue: "border-rose-200 bg-rose-50 text-rose-800",
    partially_paid: "border-amber-200 bg-amber-50 text-amber-800",
    sent: "border-blue-200 bg-blue-50 text-blue-800",
    cancelled: "border-slate-200 bg-slate-50 text-slate-600",
    draft: "border-slate-200 bg-slate-50 text-slate-700",
  }[status] ?? "border-slate-200 bg-slate-50 text-slate-700"

  return (
    <Badge variant="outline" className={`shrink-0 ${statusClass}`}>
      {invoiceLabels[status] ?? status}
    </Badge>
  )
}

function InvoiceBalanceSummary({
  invoice,
  taxRatePercent,
}: {
  invoice: PortalInvoice
  taxRatePercent: number
}) {
  const remainingCents = invoiceRemainingCents(invoice)
  const payments = invoice.payments ?? []
  const taxCents = invoiceTaxCents(invoice.amount_cents, taxRatePercent)

  return (
    <div className="space-y-2.5">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <dt className="text-muted-foreground">Service total</dt>
          <dd className="mt-0.5 font-medium">
            {currency.format(invoice.amount_cents / 100)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">
            Sales tax ({taxRatePercent}%)
          </dt>
          <dd className="mt-0.5 font-medium">
            {currency.format(taxCents / 100)}
          </dd>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Payments received</dt>
          <dd className="mt-0.5 font-medium">
            {currency.format(
              payments.reduce(
                (total, payment) => total + payment.amount_cents,
                0,
              ) / 100,
            )}
          </dd>
        </div>
        <div className="col-span-2 flex items-center justify-between gap-4 rounded-md bg-muted/40 px-2.5 py-2">
          <dt className="text-muted-foreground">Remaining balance</dt>
          <dd className="text-sm font-bold text-foreground">
            {currency.format(
              invoiceTotalCents(remainingCents, taxRatePercent) / 100,
            )}
          </dd>
        </div>
      </dl>

      {payments.length > 0 ? (
        <details className="border-t pt-2">
          <summary className="cursor-pointer text-xs font-medium text-primary hover:underline">
            Payment history ({payments.length})
          </summary>
          <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
            {payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
              >
                <span className="flex items-center gap-2">
                  <span>{paymentDate(payment.paid_at)}</span>
                  <span className="text-emerald-700">Paid</span>
                </span>
                <span className="font-medium text-foreground">
                  {currency.format(payment.amount_cents / 100)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <div className="border-t pt-2 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Payment history</p>
          <p className="mt-1">No payments received yet.</p>
        </div>
      )}
    </div>
  )
}

function EmptyState({
  title,
  body,
}: {
  title: string
  body: string
}) {
  return (
    <div className="rounded-lg border border-dashed px-5 py-8 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  )
}
