"use client"

import type React from "react"
import { useEffect, useRef, useState } from "react"
import {
  ArrowDownToLine,
  ArrowUpRight,
  BriefcaseBusiness,
  ChevronDown,
  FileText,
  LogOut,
  Pencil,
  Plus,
  UserCircle,
  Waves,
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
  updated_at?: string | null
  workflow_stage?: string
  approval_status?: string
  assigned_team?: string | null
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
  invoice_number: string
  description: string
  amount_cents: number
  status: string
  due_date: string | null
}

const projectLabels: Record<string, string> = {
  planning: "Request created",
  approved: "Approved",
  team_assigned: "Team assigned",
  locked: "Approved",
  in_progress: "In progress",
  review: "Review materials",
  payment: "Make payment",
  complete: "Finished",
  on_hold: "Needs more details",
}

const invoiceLabels: Record<string, string> = {
  draft: "Draft",
  sent: "Awaiting payment",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
}

const serviceOptions = [
  "Web design",
  "Website development",
  "Hosting",
  "E-commerce",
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

// Explicit UTC formatting guarantees identical server/client output.
const dateTime = (value?: string | null) => {
  if (!value) return "Not available"

  const parsed = new Date(value)

  if (Number.isNaN(parsed.getTime())) return "Not available"

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ]

  const month = months[parsed.getUTCMonth()]
  const day = parsed.getUTCDate()
  const year = parsed.getUTCFullYear()

  const hours = parsed.getUTCHours()
  const minutes = String(parsed.getUTCMinutes()).padStart(2, "0")
  const period = hours >= 12 ? "PM" : "AM"
  const displayHour = hours % 12 || 12

  return `${month} ${day}, ${year} at ${displayHour}:${minutes} ${period} UTC`
}

const standardProjectStages = [
  "Request created",
  "Approved",
  "Team assigned",
  "In progress / making",
  "Review materials",
  "Make payment",
  "Finished",
]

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
}: {
  profile: PortalProfile
  projects: PortalProject[]
  invoices: PortalInvoice[]
}) {
  const router = useRouter()

  const [projectList, setProjectList] = useState(projects)
  const [invoiceList] = useState(invoices)
  const [name, setName] = useState(profile.display_name)
  const [company, setCompany] = useState(profile.company_name)
  const [accountNotice, setAccountNotice] = useState("")
  const [savingAccount, setSavingAccount] = useState(false)
  const [activeView, setActiveView] = useState<"home" | "account">("home")
  const [menuOpen, setMenuOpen] = useState(false)

  const [requestOpen, setRequestOpen] = useState(false)
  const [requestStep, setRequestStep] = useState(1)
  const [selectedServices, setSelectedServices] = useState<string[]>([])
  const [projectName, setProjectName] = useState("")
  const [projectDescription, setProjectDescription] = useState("")
  const [projectDueDate, setProjectDueDate] = useState("")
  const [projectNotice, setProjectNotice] = useState("")
  const [requestPending, setRequestPending] = useState(false)

  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setProjectList(projects)
  }, [projects])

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

    const description = [
      `Services requested: ${selectedServices.join(", ")}`,
      projectDescription,
    ]
      .filter(Boolean)
      .join("\n\n")

    try {
      const response = await fetch("/api/portal/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: projectName.trim(),
          description,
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

  async function signOut() {
    await createClient().auth.signOut()
    router.replace("/login")
    router.refresh()
  }

  const firstName =
    profile.display_name.trim().split(/\s+/)[0] || "there"

  const activeProjects = projectList.filter(
    (item) => !["complete", "on_hold"].includes(item.status),
  ).length

  const openInvoices = invoiceList.filter((item) =>
    ["sent", "overdue"].includes(item.status),
  )

  const outstanding = openInvoices.reduce(
    (sum, item) => sum + item.amount_cents,
    0,
  )

  const toggleService = (service: string) =>
    setSelectedServices((current) =>
      current.includes(service)
        ? current.filter((item) => item !== service)
        : [...current, service],
    )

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
                    setActiveView("account")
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
          notice={accountNotice}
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

          <div className="grid gap-4 sm:grid-cols-3">
            <SummaryCard
              icon={
                <BriefcaseBusiness
                  aria-hidden="true"
                  className="size-5"
                />
              }
              label="Active projects"
              value={String(activeProjects)}
            />
            <SummaryCard
              icon={<FileText aria-hidden="true" className="size-5" />}
              label="Open invoices"
              value={String(openInvoices.length)}
            />
            <SummaryCard
              icon={
                <ArrowDownToLine
                  aria-hidden="true"
                  className="size-5"
                />
              }
              label="Outstanding balance"
              value={currency.format(outstanding / 100)}
            />
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
            <Card>
              <CardHeader>
                <CardTitle>Your projects</CardTitle>
                <CardDescription>
                  Open a project to edit its details and view its latest update.
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-col gap-3">
                {projectList.length ? (
                  projectList.map((project) => (
                    <div
                      key={project.id}
                      className="flex w-full flex-col gap-3 rounded-lg border p-4 transition-colors hover:border-primary/50 hover:bg-muted/30"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(`/portal/projects/${project.id}`)
                            }
                            className="flex max-w-full items-center gap-2 text-left hover:text-primary"
                          >
                            <h3 className="truncate font-semibold">
                              {project.name}
                            </h3>
                            <Pencil
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-muted-foreground"
                            />
                          </button>

                          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                            {project.description ||
                              "Your team is keeping this project moving."}
                          </p>
                        </div>

                        <Badge
                          className={
                            projectStatusClasses[project.status] ??
                            "border-slate-200 bg-slate-50 text-slate-700"
                          }
                        >
                          {projectLabels[project.status] ?? project.status}
                        </Badge>
                      </div>

              <ProjectProgressBar
                project={project}
                clientName={profile.display_name || "You"}
                showMessages={false}
            showStatusUpdates={false}
              />

                      <div className="flex items-center justify-between gap-3">
                        <p className="text-xs text-muted-foreground">
                          Target date: {date(project.due_date)} · Updated{" "}
                          {dateTime(project.updated_at)}
                        </p>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            router.push(`/portal/projects/${project.id}`)
                          }
                        >
                          View details
                        </Button>
                      </div>
                    </div>
                  ))
                ) : (
                  <EmptyState
                    title="No projects yet"
                    body="Request your first project below to get started."
                  />
                )}
              </CardContent>
            </Card>

            <Card className="flex flex-col justify-between">
              <CardHeader>
                <CardTitle>Have a new idea?</CardTitle>
                <CardDescription>
                  Walk us through what you need and request a project in a few
                  quick steps.
                </CardDescription>
              </CardHeader>

              <CardContent>
                <Button type="button" onClick={openProjectRequest}>
                  <Plus aria-hidden="true" data-icon="inline-start" />
                  Start a project request
                </Button>

                {projectNotice && (
                  <p
                    role="status"
                    className="mt-3 text-sm text-muted-foreground"
                  >
                    {projectNotice}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>
                Billing history and payment status.
              </CardDescription>
            </CardHeader>

            <CardContent>
              {invoiceList.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                        <th className="pb-3 pr-4 font-medium">Invoice</th>
                        <th className="pb-3 pr-4 font-medium">
                          Description
                        </th>
                        <th className="pb-3 pr-4 font-medium">Due date</th>
                        <th className="pb-3 pr-4 font-medium">Amount</th>
                        <th className="pb-3 font-medium">Status</th>
                      </tr>
                    </thead>

                    <tbody>
                      {invoiceList.map((invoice) => (
                        <tr
                          key={invoice.id}
                          className="border-b last:border-0"
                        >
                          <td className="py-4 pr-4 font-medium">
                            {invoice.invoice_number}
                          </td>
                          <td className="py-4 pr-4 text-muted-foreground">
                            {invoice.description || "Professional services"}
                          </td>
                          <td className="py-4 pr-4 text-muted-foreground">
                            {date(invoice.due_date)}
                          </td>
                          <td className="py-4 pr-4 font-medium">
                            {currency.format(invoice.amount_cents / 100)}
                          </td>
                          <td className="py-4">
                            <Badge
                              variant={
                                invoice.status === "paid"
                                  ? "secondary"
                                  : "outline"
                              }
                            >
                              {invoiceLabels[invoice.status] ?? invoice.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="No invoices yet"
                  body="Invoices from your Tsunami team will appear here."
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}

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
              </div>
            )}

            {requestStep === 2 && (
              <div className="flex flex-col gap-4">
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
                    placeholder="Website redesign"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="wizard-project-goals">
                    What are your goals?
                  </Label>
                  <Textarea
                    id="wizard-project-goals"
                    required
                    maxLength={1000}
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

            {projectNotice && (
              <p role="status" className="text-sm text-destructive">
                {projectNotice}
              </p>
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
                    (requestStep === 2 &&
                      (!projectName.trim() || !projectDescription.trim()))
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

    </main>
  )
}

export function CustomerProjectPage({
  profile,
  project: initialProject,
}: {
  profile: PortalProfile
  project: PortalProject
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
  const [notice, setNotice] = useState("")
  const [pending, setPending] = useState(false)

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
    <main className="min-h-screen bg-muted/40 text-foreground">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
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
                Client space
              </span>
            </span>
          </button>

          <span className="hidden text-sm text-muted-foreground sm:inline">
            {profile.display_name || profile.email}
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <button
          type="button"
          onClick={() => router.push("/portal")}
          className="text-sm font-medium text-primary hover:underline"
        >
          ← Back to client home
        </button>

        <div className="mt-4 mb-5">
          <p className="mb-1 text-xs font-semibold tracking-wide text-primary">
            PROJECT DETAILS
          </p>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {project.name}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage your project details and follow the conversation with your
            Tsunami team.
          </p>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.72fr)]">
          <div className="flex flex-col gap-4">
            <ProjectProgressBar
              project={project}
              clientName={profile.display_name || "You"}
              showMessages={false}
              showStatusUpdates
            />

            <Card>
              <CardHeader className="p-4 pb-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <CardTitle>Project details</CardTitle>
                    <CardDescription>
                      {canEdit
                        ? "Update your project information before work begins."
                        : "Your project details are locked while your team works on it."}
                    </CardDescription>
                  </div>
                  <Badge
                    className={
                      projectStatusClasses[project.status] ??
                      "border-slate-200 bg-slate-50 text-slate-700"
                    }
                  >
                    {projectLabels[project.status] ?? project.status}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-4 pt-0">
                <form onSubmit={saveProjectDetails} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="project-name">Project name</Label>
                    <Input
                      id="project-name"
                      required
                      maxLength={160}
                      disabled={!canEdit}
                      value={projectName}
                      onChange={(event) => setProjectName(event.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="project-description">
                      Project goals and details
                    </Label>
                    <Textarea
                      id="project-description"
                      maxLength={1000}
                      disabled={!canEdit}
                      value={projectDescription}
                      onChange={(event) =>
                        setProjectDescription(event.target.value)
                      }
                      placeholder="Share any updated goals, requirements, or context for your team."
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="project-due-date">Target date</Label>
                    <Input
                      id="project-due-date"
                      type="date"
                      disabled={!canEdit}
                      value={projectDueDate}
                      onChange={(event) => setProjectDueDate(event.target.value)}
                    />
                  </div>

                  {notice && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {notice}
                    </p>
                  )}

                  {canEdit && (
                    <div className="flex justify-end">
                      <Button type="submit" disabled={pending}>
                        {pending ? "Saving…" : "Save project details"}
                      </Button>
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>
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

function AccountSettings({
  name,
  company,
  email,
  notice,
  saving,
  setName,
  setCompany,
  saveProfile,
  back,
}: {
  name: string
  company: string
  email: string | null
  notice: string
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

            {notice && (
              <p role="status" className="text-sm text-muted-foreground">
                {notice}
              </p>
            )}

            <Button type="submit" variant="outline" disabled={saving}>
              {saving ? "Saving…" : "Save account details"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

function ProjectProgressBar({
  project,
  clientName,
  showMessages,
  showStatusUpdates,
}: {
  project: PortalProject
  clientName: string
  showMessages: boolean
  showStatusUpdates: boolean
}) {
  const currentStage = projectStageIndex(project)
  const stages = projectStages(project)

  const [updates, setUpdates] = useState<PortalProjectUpdate[]>([])
  const [attachmentUrls, setAttachmentUrls] = useState<
    Record<string, string>
  >({})
  const [responseProjectId, setResponseProjectId] = useState("")
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    const client = createClient()

    async function loadUpdates() {
      if (!showMessages && !showStatusUpdates) {
        setLoading(false)
        return
      }

      setLoading(true)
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
          .order("created_at", { ascending: true })
          .limit(10)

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
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadUpdates()

    return () => {
      active = false
    }
  }, [project.id, showMessages, showStatusUpdates])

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

  return (
    <div className="rounded-lg border bg-background p-3">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Project progress</p>
        <p className="text-xs text-muted-foreground">
          {stages[currentStage]}
        </p>
      </div>

      <div
        className={`grid gap-1 ${
          stages.length === 8 ? "grid-cols-8" : "grid-cols-7"
        }`}
      >
        {stages.map((stage, index) => (
          <div
            key={stage}
            className="flex min-w-0 flex-col items-center gap-2"
          >
            <div
              className={`h-2 w-full rounded-full ${
                index <= currentStage ? "bg-primary" : "bg-muted"
              }`}
            />
            <span
              className={`text-center text-[10px] leading-tight sm:text-xs ${
                index === currentStage
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {stage}
            </span>
          </div>
        ))}
      </div>

      {showStatusUpdates && loading && (
        <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">
          Loading project updates…
        </p>
      )}

      {showStatusUpdates && !loading && statusUpdates.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Status updates
          </p>

          <div className="mt-2 space-y-2">
            {statusUpdates.map((update) => (
              <div
                key={update.id}
                className="rounded-lg border bg-muted/30 p-3"
              >
                <div className="flex items-center justify-between gap-4">
                  <p className="text-sm font-medium">{update.title}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {dateTime(update.created_at)}
                  </p>
                </div>
                {update.message && (
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                    {update.message}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showMessages && !loading && chatMessages.length > 0 && (
        <div className="mt-4 border-t pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Project messages
          </p>

          <div className="mt-3 space-y-4">
            {chatMessages.map((update) => {
              const isClientMessage = update.update_type === "client_response"
              const sender = isClientMessage ? clientName : "Tsunami Support"

              return (
                <div
                  key={update.id}
                  className={`flex flex-col ${
                    isClientMessage ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl border px-3 py-2.5 shadow-sm ${
                      isClientMessage
                        ? "rounded-br-sm border-primary/20 bg-primary/10"
                        : update.update_type === "details_requested"
                          ? "rounded-bl-sm border-amber-200 bg-amber-50/70"
                          : "rounded-bl-sm bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-xs font-semibold text-foreground">
                        {sender}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {dateTime(update.created_at)}
                      </p>
                    </div>

                    {update.title && update.title !== "Client response" && (
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {update.title}
                      </p>
                    )}

                    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                      {update.message}
                    </p>

                    {update.attachment_name &&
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
                        <p className="mt-2 text-xs font-medium text-muted-foreground">
                          Attachment: {update.attachment_name}
                        </p>
                      ))}
                  </div>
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
    </div>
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

  const canMessage =
    project.workflow_stage !== "request_created" || project.status !== "planning"

  useEffect(() => {
    let active = true
    const client = createClient()

    async function loadMessages() {
      setLoading(true)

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
    <Card className="h-fit">
      <CardHeader className="p-4 pb-3">
        <CardTitle>Project messages</CardTitle>
        <CardDescription>
          Message Tsunami Support about this project.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-4 pt-0">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading messages…</p>
        ) : updates.length > 0 ? (
          <div className="space-y-3">
            {updates.map((update) => {
              const isClientMessage = update.update_type === "client_response"
              const sender = isClientMessage ? clientName : "Tsunami Support"

              return (
                <div
                  key={update.id}
                  className={`flex flex-col ${
                    isClientMessage ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-full rounded-2xl border px-3 py-2.5 shadow-sm ${
                      isClientMessage
                        ? "rounded-br-sm border-primary/20 bg-primary/10"
                        : "rounded-bl-sm border-amber-200 bg-amber-50/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-xs font-semibold text-foreground">
                        {sender}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {dateTime(update.created_at)}
                      </p>
                    </div>

                    {update.title && update.title !== "Client response" && (
                      <p className="mt-1 text-xs font-medium text-muted-foreground">
                        {update.title}
                      </p>
                    )}

                    <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">
                      {update.message}
                    </p>

                    {update.attachment_name &&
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
                        <p className="mt-2 text-xs font-medium text-muted-foreground">
                          Attachment: {update.attachment_name}
                        </p>
                      ))}
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No messages yet. Start the conversation below.
          </p>
        )}

        {canMessage && <ProjectResponseComposer projectId={project.id} />}
      </CardContent>
    </Card>
  )
}

function ProjectResponseComposer({
  projectId,
}: {
  projectId: string
}) {
  const [message, setMessage] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState("")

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

      window.setTimeout(() => {
        window.location.reload()
      }, 700)
    } catch {
      setNotice("Your response could not be sent. Please try again.")
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={sendResponse}
      className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3"
    >
      <p className="text-sm font-medium">Message Tsunami Support</p>

      <p className="mt-1 text-xs text-muted-foreground">
        Send a message or attach a file for your project team.
      </p>

      <Textarea
        className="mt-2 bg-background"
        required
        maxLength={2000}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        placeholder="Write a message to Tsunami Support..."
      />

      <div className="mt-2 flex flex-col gap-1.5">
        <Label htmlFor={`client-response-file-${projectId}`}>
          Attach a file (optional)
        </Label>

        <Input
          id={`client-response-file-${projectId}`}
          className="bg-background"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.zip"
          onChange={(event) =>
            setFile(event.target.files?.[0] ?? null)
          }
        />
      </div>

      {notice && (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          {notice}
        </p>
      )}

      <Button type="submit" className="mt-2" disabled={pending}>
        {pending ? "Sending…" : "Send message"}
      </Button>
    </form>
  )
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode
  label: string
  value: string
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <span className="inline-flex size-10 items-center justify-center rounded-lg bg-muted text-primary">
          {icon}
        </span>

        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 truncate text-xl font-semibold">{value}</p>
        </div>
      </CardContent>
    </Card>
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
