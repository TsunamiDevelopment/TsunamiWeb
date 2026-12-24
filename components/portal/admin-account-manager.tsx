"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Check,
  Clipboard,
  CircleAlert,
  Clock3,
  KeyRound,
  Mail,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserRound,
  X,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

import type {
  AdminAccount,
  AdminAccountData,
  AdminAccountEvent,
} from "@/components/portal/admin-account-types"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { rolePermissions } from "@/components/portal/admin-role-types"
import { useStatusNotice } from "@/components/portal/use-status-notice"

type Action = "approve_email" | "resend_email" | "disable" | "enable"
type AccountChannel = "directory" | "roles" | "activity"
const accountChannelValues: AccountChannel[] = ["directory", "roles", "activity"]

function accountChannelFromUrl(): AccountChannel {
  if (typeof window === "undefined") return "directory"
  const requestedChannel = new URLSearchParams(window.location.search).get("channel") as AccountChannel | null
  return requestedChannel && accountChannelValues.includes(requestedChannel) ? requestedChannel : "directory"
}

const eventLabels: Record<AdminAccountEvent["event_type"], string> = {
  role_assigned: "Role assigned",
  role_removed: "Role removed",
  email_manually_approved: "Email manually approved",
  account_disabled: "Account disabled",
  account_enabled: "Account enabled",
  account_deleted: "Account deleted",
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  })

export function AdminAccountManager({
  initialData,
  adminUserId,
  onUpdateCustomer,
}: {
  initialData: AdminAccountData
  adminUserId: string
  onUpdateCustomer: (id: string, name: string, company: string) => Promise<string | null>
}) {
  const [data, setData] = useState(initialData)
  const [filter, setFilter] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "disabled" | "email_pending" | "email_confirmed" | "invitation_pending" | "invitation_expired">("all")
  const [roleFilter, setRoleFilter] = useState("all")
  const [pendingId, setPendingId] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const setNotice = useStatusNotice()
  const [deleteId, setDeleteId] = useState("")
  const [deleteConfirmation, setDeleteConfirmation] = useState("")
  const [deleteProjects, setDeleteProjects] = useState(true)
  const [deleteInvoices, setDeleteInvoices] = useState(true)
  const [channel, setChannel] = useState<AccountChannel>("directory")
  const [accessAccountId, setAccessAccountId] = useState("")
  const [editingCustomerId, setEditingCustomerId] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [customerCompany, setCustomerCompany] = useState("")
  const [customerPending, setCustomerPending] = useState(false)
  const [invitationOpen, setInvitationOpen] = useState(false)
  const [invitationPending, setInvitationPending] = useState(false)
  const [invitationEmail, setInvitationEmail] = useState("")
  const [invitationName, setInvitationName] = useState("")
  const [invitationCompany, setInvitationCompany] = useState("")
  const [invitationRole, setInvitationRole] = useState("")
  const [invitationMessage, setInvitationMessage] = useState("")
  const liveRefreshInFlight = useRef(false)
  const [activityEvents, setActivityEvents] = useState<AdminAccountEvent[]>(initialData.events)
  const [activityPage, setActivityPage] = useState(1)
  const [activityTotalPages, setActivityTotalPages] = useState(1)
  const [activityTypeFilter, setActivityTypeFilter] = useState("all")
  const [activityStatusFilter, setActivityStatusFilter] = useState("all")
  const [activitySearch, setActivitySearch] = useState("")
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityError, setActivityError] = useState("")
  const activityRequestSequence = useRef(0)

  useEffect(() => {
    setChannel(accountChannelFromUrl())
  }, [])

  const visibleAccounts = useMemo(() => {
    const normalized = filter.trim().toLowerCase()

    return data.accounts.filter((account) => {
      const matchesSearch = !normalized ||
        `${account.email ?? ""} ${account.displayName} ${account.companyName}`
          .toLowerCase()
          .includes(normalized)
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && !account.isDisabled && account.invitationStatus !== "pending" && account.invitationStatus !== "expired") ||
        (statusFilter === "disabled" && account.isDisabled) ||
        (statusFilter === "email_pending" && !account.emailConfirmedAt) ||
        (statusFilter === "email_confirmed" && Boolean(account.emailConfirmedAt)) ||
        (statusFilter === "invitation_pending" && account.invitationStatus === "pending") ||
        (statusFilter === "invitation_expired" && account.invitationStatus === "expired")
      const matchesRole =
        roleFilter === "all" ||
        (roleFilter === "full_admin" && account.isAdmin) ||
        account.roles.some((role) => role.id === roleFilter)

      return matchesSearch && matchesStatus && matchesRole
    })
  }, [data.accounts, filter, roleFilter, statusFilter])

  const accessAccount = data.accounts.find(
    (account) => account.id === accessAccountId
  )

  const editingCustomer = data.accounts.find(
    (account) => account.id === editingCustomerId
  )

  const loadActivityPage = useCallback(async (page: number, eventType: string, status: string, search: string) => {
    const requestSequence = activityRequestSequence.current + 1
    activityRequestSequence.current = requestSequence
    setActivityLoading(true)
    setActivityError("")
    const params = new URLSearchParams({ page: String(page), eventType, status })
    if (search.trim()) params.set("search", search.trim())
    try {
      const response = await fetch(`/api/admin/account-activity?${params.toString()}`, { cache: "no-store" })
      const result = await response.json().catch(() => null) as { events?: AdminAccountEvent[]; totalPages?: number; error?: string } | null
      if (!response.ok || !result?.events) throw new Error(result?.error ?? "Unable to load account activity.")
      if (requestSequence !== activityRequestSequence.current) return
      setActivityEvents(result.events)
      setActivityTotalPages(result.totalPages ?? 1)
    } catch (error) {
      if (requestSequence !== activityRequestSequence.current) return
      setActivityError(error instanceof Error ? error.message : "Unable to load account activity.")
      setActivityEvents([])
      setActivityTotalPages(1)
    } finally {
      if (requestSequence === activityRequestSequence.current) setActivityLoading(false)
    }
  }, [])

  useEffect(() => {
    if (channel !== "activity") return
    const timer = window.setTimeout(() => {
      void loadActivityPage(activityPage, activityTypeFilter, activityStatusFilter, activitySearch)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [activityPage, activitySearch, activityStatusFilter, activityTypeFilter, channel, loadActivityPage])

  const refreshAccounts = useCallback(async () => {
    const response = await fetch("/api/admin/users", {
      cache: "no-store",
    })

    const result = await response.json().catch(() => null) as
      | AdminAccountData
      | { error?: string }
      | null

    if (!response.ok || !result || !("accounts" in result)) {
      throw new Error(
        result && "error" in result
          ? result.error ?? "Unable to refresh accounts."
          : "Unable to refresh accounts."
      )
    }

    setData(result)
  }, [])

  useEffect(() => {
    let disposed = false

    const refreshInBackground = async () => {
      if (disposed || document.hidden || liveRefreshInFlight.current) return
      liveRefreshInFlight.current = true
      try {
        await refreshAccounts()
      } catch {
        // Keep the current directory visible when a background refresh fails.
        // The manual Refresh action still reports errors to the administrator.
      } finally {
        liveRefreshInFlight.current = false
      }
    }

    const interval = window.setInterval(() => { void refreshInBackground() }, 15000)
    window.addEventListener("focus", refreshInBackground)
    document.addEventListener("visibilitychange", refreshInBackground)

    return () => {
      disposed = true
      window.clearInterval(interval)
      window.removeEventListener("focus", refreshInBackground)
      document.removeEventListener("visibilitychange", refreshInBackground)
    }
  }, [refreshAccounts])

  async function refreshNow() {
    setRefreshing(true)
    setNotice("")

    try {
      await refreshAccounts()
      setNotice("Account list refreshed.")
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to refresh accounts."
      )
    } finally {
      setRefreshing(false)
    }
  }

  async function performAction(account: AdminAccount, action: Action) {
    setPendingId(account.id)
    setNotice("")

    try {
      const response = await fetch(`/api/admin/users/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      })

      const result = await response.json().catch(() => null) as
        | { error?: string }
        | null

      if (!response.ok) {
        throw new Error(
          result?.error ?? "Unable to complete the account action."
        )
      }

      await refreshAccounts()

      setNotice(
        action === "approve_email"
          ? "Email approved. The account can now sign in."
          : action === "resend_email"
            ? "Verification email sent."
          : action === "disable"
            ? "Account disabled."
            : "Account enabled."
      )
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to complete the account action."
      )
    } finally {
      setPendingId("")
    }
  }

  async function assignCustomRole(
    account: AdminAccount,
    role: AdminRole
  ) {
    const assigned = account.roles.some(
      (item) => item.id === role.id
    )

    setPendingId(account.id)
    setNotice("")

    try {
      const response = await fetch(`/api/admin/users/${account.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: assigned ? "remove_role" : "assign_role",
          roleId: role.id,
        }),
      })

      const result = await response.json().catch(() => null) as
        | { error?: string }
        | null

      if (!response.ok) {
        throw new Error(
          result?.error ?? "Unable to update the account role."
        )
      }

      await refreshAccounts()

      setNotice(
        assigned
          ? `${role.name} removed from the account.`
          : `${role.name} assigned to the account.`
      )
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to update the account role."
      )
    } finally {
      setPendingId("")
    }
  }

  async function deleteAccount(account: AdminAccount) {
    const expected = account.email ?? account.id

    if (deleteConfirmation !== expected) return

    setPendingId(account.id)
    setNotice("")

    try {
      const response = await fetch(`/api/admin/users/${account.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deleteProjects, deleteInvoices }),
      })

      const result = await response.json().catch(() => null) as
        | { error?: string }
        | null

      if (!response.ok) {
        throw new Error(
          result?.error ?? "Unable to delete this account."
        )
      }

      await refreshAccounts()
      setDeleteId("")
      setDeleteConfirmation("")
      setDeleteProjects(true)
      setDeleteInvoices(true)
      setNotice("Account permanently deleted.")
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to delete this account."
      )
    } finally {
      setPendingId("")
    }
  }

  function startEditingCustomer(account: AdminAccount) {
    setEditingCustomerId(account.id)
    setCustomerName(account.displayName)
    setCustomerCompany(account.companyName)
  }

  async function saveCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingCustomerId) return
    setCustomerPending(true)
    setNotice("")
    try {
      const error = await onUpdateCustomer(
        editingCustomerId,
        customerName,
        customerCompany,
      )

      if (error) {
        setNotice(error)
        return
      }

      setData((current) => ({
        ...current,
        accounts: current.accounts.map((account) =>
          account.id === editingCustomerId
            ? {
                ...account,
                displayName: customerName.trim(),
                companyName: customerCompany.trim(),
              }
            : account,
        ),
      }))
      setEditingCustomerId("")
      setNotice("Customer details saved.")
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Unable to update this customer profile.",
      )
    } finally {
      setCustomerPending(false)
    }
  }

  async function createInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setInvitationPending(true)
    setNotice("")
    try {
      const response = await fetch("/api/admin/invitations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: invitationEmail, displayName: invitationName, companyName: invitationCompany, roleId: invitationRole || null, message: invitationMessage }) })
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "Unable to send the invitation.")
      await refreshAccounts()
      setInvitationOpen(false)
      setInvitationEmail(""); setInvitationName(""); setInvitationCompany(""); setInvitationRole(""); setInvitationMessage("")
      setNotice("Invitation sent. The customer can create their password from the email.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to send the invitation.")
    } finally { setInvitationPending(false) }
  }

  async function resendInvitation(account: AdminAccount) {
    setPendingId(account.id); setNotice("")
    try {
      const response = await fetch(`/api/admin/invitations/${account.id}`, { method: "POST" })
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "Unable to resend the invitation.")
      await refreshAccounts(); setNotice("Invitation resent.")
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to resend the invitation.") }
    finally { setPendingId("") }
  }

  function copyInvitationDetails(account: AdminAccount) {
    void navigator.clipboard.writeText([`Email: ${account.email ?? ""}`, `Status: ${account.invitationStatus}`, `Sent: ${account.invitationSentAt ? dateTime(account.invitationSentAt) : "Not available"}`, `Accepted: ${account.invitationAcceptedAt ? dateTime(account.invitationAcceptedAt) : "Not accepted"}`].join("\n"))
    setNotice("Invitation details copied.")
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-lg border bg-background p-1.5">
        <nav aria-label="Account management" className="flex flex-wrap gap-1">
          {([
            ["directory", "Account directory"],
            ["roles", "Roles & access"],
            ["activity", "Account activity"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setChannel(id)
                setNotice("")
                const params = new URLSearchParams(window.location.search)
                params.set("view", "accounts")
                params.set("channel", id)
                window.history.replaceState(null, "", `/admin?${params.toString()}`)
                void refreshAccounts().catch((error) => setNotice(error instanceof Error ? error.message : "Unable to refresh account data."))
              }}
              aria-current={channel === id ? "page" : undefined}
              className={`rounded-md px-3 py-2 text-sm font-medium transition ${channel === id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {channel === "roles" ? <RoleManager initialRoles={data.roles} /> : <>
      {channel === "directory" && <Card>
        <CardHeader className="border-b bg-muted/10">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <CardTitle className="flex flex-wrap items-center gap-2">
              Account directory
              {data.accounts.filter((account) => account.invitationStatus === "pending").length > 0 && <Badge variant="outline">{data.accounts.filter((account) => account.invitationStatus === "pending").length} invitation{data.accounts.filter((account) => account.invitationStatus === "pending").length === 1 ? "" : "s"} pending</Badge>}
            </CardTitle>
            <CardDescription className="mt-1">
              Manage customer access, verification, and account security.
            </CardDescription>
          </div>

          <Button onClick={() => setInvitationOpen(true)} className="w-full shrink-0 lg:w-auto">
            <Mail aria-hidden="true" data-icon="inline-start" />
            Create account
          </Button>

          </div>

          <div className="flex flex-col gap-2 pt-4 lg:flex-row lg:items-center">
            <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search accounts"
                placeholder="Search accounts"
                className="pl-9"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            </div>

            <select
              aria-label="Filter accounts by status"
              className="h-10 rounded-md border bg-background px-3 text-sm text-foreground shadow-sm outline-none focus:ring-2 focus:ring-ring"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
              <option value="email_pending">Email pending</option>
              <option value="email_confirmed">Email confirmed</option>
              <option value="invitation_pending">Invitation pending</option>
              <option value="invitation_expired">Invitation expired</option>
            </select>

            <select
              aria-label="Filter accounts by role"
              className="h-10 max-w-[190px] rounded-md border bg-background px-3 text-sm text-foreground shadow-sm outline-none focus:ring-2 focus:ring-ring"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
            >
              <option value="all">All roles</option>
              {data.accounts.some((account) => account.isAdmin) && (
                <option value="full_admin">Full administrator</option>
              )}
              {data.roles.map((role) => (
                <option key={role.id} value={role.id}>{role.name}</option>
              ))}
            </select>

            <Button
              size="sm"
              variant="outline"
              disabled={refreshing}
              onClick={refreshNow}
            >
              <RefreshCw aria-hidden="true" data-icon="inline-start" />
              <span className="hidden sm:inline">{refreshing ? "Refreshing…" : "Refresh"}</span>
              <span className="sm:hidden">Refresh</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
          {visibleAccounts.map((account) => {
            const isSelf = account.id === adminUserId
            const expectedEmail = account.email ?? account.id
            const isPending = pendingId === account.id

            return (
              <article
                key={account.id}
                className="rounded-xl border bg-background p-4 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 break-all text-base font-semibold tracking-tight sm:text-lg">
                        {account.email ?? "Email unavailable"}
                      </h3>

                      <Badge variant={account.isDisabled ? "destructive" : account.invitationStatus === "pending" ? "outline" : account.invitationStatus === "expired" ? "destructive" : "secondary"}>
                        {account.isDisabled ? "Disabled" : account.invitationStatus === "pending" ? "Invitation pending" : account.invitationStatus === "expired" ? "Invitation expired" : "Active"}
                      </Badge>

                      <Badge
                        variant={
                          account.emailConfirmedAt
                            ? "secondary"
                            : "outline"
                        }
                      >
                        {account.emailConfirmedAt
                          ? "Email confirmed"
                          : "Email pending"}
                      </Badge>

                      {account.deletionDaysRemaining !== null && (
                        <Badge variant="destructive" className="gap-1">
                          <Clock3 aria-hidden="true" className="size-3" />
                          {account.deletionDaysRemaining === 0
                            ? "Pending deletion"
                            : `Auto-delete in ${account.deletionDaysRemaining}d`}
                        </Badge>
                      )}

                    </div>

                    <p className="mt-1 text-sm text-muted-foreground">
                      {account.displayName || "No customer name provided"}
                      {account.companyName && <span> · {account.companyName}</span>}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        Access
                      </span>
                      {account.isAdmin && <Badge variant="default">Full administrator</Badge>}
                      {account.roles.slice(0, 2).map((role) => <Badge key={role.id} variant="outline">{role.name}</Badge>)}
                      {account.roles.length > 2 && <span className="text-xs text-muted-foreground">+{account.roles.length - 2} more</span>}
                      {!account.isAdmin && account.roles.length === 0 && <span className="text-xs text-muted-foreground">No custom roles</span>}
                    </div>

                    <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Created {dateTime(account.createdAt)}</span>
                      {account.invitationSentAt && <span>Invitation sent {dateTime(account.invitationSentAt)}</span>}
                      {account.invitationAcceptedAt && <span>Accepted {dateTime(account.invitationAcceptedAt)}</span>}
                      <span>Last sign-in {account.lastSignInAt ? dateTime(account.lastSignInAt) : "Never"}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
                    {account.invitationStatus === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending}
                        onClick={() => resendInvitation(account)}
                      >
                        <Mail aria-hidden="true" data-icon="inline-start" />
                        <span className="hidden md:inline">Resend invitation</span>
                        <span className="md:hidden">Resend</span>
                      </Button>
                    )}

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="outline"
                          aria-label={`Actions for ${account.email ?? "this account"}`}
                          disabled={isPending}
                        >
                          <MoreHorizontal aria-hidden="true" className="size-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-56">
                        <DropdownMenuLabel>Account actions</DropdownMenuLabel>
                        {account.invitationStatus === "pending" && <DropdownMenuItem onSelect={() => resendInvitation(account)}><Mail aria-hidden="true" />Resend invitation</DropdownMenuItem>}
                        {account.invitationStatus === "pending" && <DropdownMenuItem onSelect={() => copyInvitationDetails(account)}><Clipboard aria-hidden="true" />Copy invitation details</DropdownMenuItem>}
                        {account.hasProfile && (
                          <DropdownMenuItem onSelect={() => startEditingCustomer(account)}>
                            <Pencil aria-hidden="true" />
                            Edit customer
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          disabled={isSelf || account.isDisabled}
                          onSelect={() => setAccessAccountId(account.id)}
                        >
                          <UserRound aria-hidden="true" />
                          Manage access
                        </DropdownMenuItem>

                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>Account status</DropdownMenuLabel>
                        {!account.emailConfirmedAt && !account.isDisabled && account.invitationStatus === "none" && (
                          <DropdownMenuItem onSelect={() => performAction(account, "approve_email")}>
                            <Check aria-hidden="true" />
                            Approve email manually
                          </DropdownMenuItem>
                        )}
                        {!account.isDisabled && (
                          <DropdownMenuItem
                            disabled={isSelf || account.isAdmin}
                            onSelect={() => performAction(account, "disable")}
                          >
                            <ShieldOff aria-hidden="true" />
                            Disable account
                          </DropdownMenuItem>
                        )}
                        {account.isDisabled && (
                          <DropdownMenuItem onSelect={() => performAction(account, "enable")}>
                            <ShieldCheck aria-hidden="true" />
                            Enable account
                          </DropdownMenuItem>
                        )}

                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          disabled={isSelf}
                          className="text-destructive focus:text-destructive"
                          onSelect={() => {
                            setDeleteId(account.id)
                            setDeleteConfirmation("")
                            setDeleteProjects(true)
                            setDeleteInvoices(true)
                          }}
                        >
                          <Trash2 aria-hidden="true" />
                          Delete account
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {isSelf && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Your own account roles and account status cannot be changed here.
                  </p>
                )}

                {account.isAdmin && !isSelf && !account.isDisabled && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Remove full administrator access before disabling this account.
                  </p>
                )}

                {account.isDisabled && (
                  <p className="mt-3 text-xs text-muted-foreground">
                    Sign-in and Supabase data access are blocked until this account is enabled.
                  </p>
                )}

                {deleteId === account.id && (
                  <div className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-4">
                    <div className="flex gap-3">
                      <CircleAlert
                        aria-hidden="true"
                        className="mt-0.5 size-5 shrink-0 text-destructive"
                      />

                      <div className="min-w-0">
                        <h4 className="font-semibold">
                          Permanently delete this account?
                        </h4>

                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          This cannot be undone. The customer&apos;s profile and
                          login sessions will be deleted. Choose what to do
                          with any attached records, then type{" "}
                          <span className="font-medium text-foreground">
                            {expectedEmail}
                          </span>{" "}
                          to confirm.
                        </p>
                      </div>
                    </div>

                    {(account.projectCount > 0 || account.invoiceCount > 0) && (
                      <div className="mt-4 space-y-3 rounded-md border bg-background p-3">
                        <p className="text-sm font-medium">Attached records</p>
                        {account.projectCount > 0 && (
                          <label className="flex items-start gap-3 text-sm">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 accent-primary"
                              checked={deleteProjects}
                              onChange={(event) => setDeleteProjects(event.target.checked)}
                            />
                            <span>
                              Delete {account.projectCount} project{account.projectCount === 1 ? "" : "s"}
                              <span className="block text-xs text-muted-foreground">
                                Unchecked projects will remain without an account owner.
                              </span>
                            </span>
                          </label>
                        )}
                        {account.invoiceCount > 0 && (
                          <label className="flex items-start gap-3 text-sm">
                            <input
                              type="checkbox"
                              className="mt-0.5 size-4 accent-primary"
                              checked={deleteInvoices}
                              onChange={(event) => setDeleteInvoices(event.target.checked)}
                            />
                            <span>
                              Delete {account.invoiceCount} invoice{account.invoiceCount === 1 ? "" : "s"}
                              <span className="block text-xs text-muted-foreground">
                                Unchecked invoices will remain without an account owner.
                              </span>
                            </span>
                          </label>
                        )}
                      </div>
                    )}

                    <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
                      <div className="flex-1">
                        <Label htmlFor={`delete-confirm-${account.id}`}>
                          Confirm account email
                        </Label>

                        <Input
                          id={`delete-confirm-${account.id}`}
                          autoComplete="off"
                          value={deleteConfirmation}
                          onChange={(event) =>
                            setDeleteConfirmation(event.target.value)
                          }
                        />
                      </div>

                      <Button
                        variant="destructive"
                        disabled={
                          isPending ||
                          deleteConfirmation !== expectedEmail
                        }
                        onClick={() => deleteAccount(account)}
                      >
                        {isPending ? "Deleting…" : "Permanently delete"}
                      </Button>

                      <Button
                        variant="outline"
                        disabled={isPending}
                        onClick={() => {
                          setDeleteId("")
                          setDeleteConfirmation("")
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </article>
            )
          })}

          {visibleAccounts.length === 0 && (
            <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {data.accounts.length
                ? "No accounts match your search."
                : "No accounts are registered yet."}
            </p>
          )}
        </CardContent>
      </Card>}

      {channel === "activity" && <Card>
        <CardHeader>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div><CardTitle>Recent account activity</CardTitle><CardDescription className="mt-1">Administrator actions are recorded for review.</CardDescription></div>
            {activityLoading && <span className="text-xs text-muted-foreground">Loading…</span>}
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_150px]">
            <Input aria-label="Search account activity" placeholder="Search administrator or account email" value={activitySearch} onChange={(event) => { setActivitySearch(event.target.value); setActivityPage(1) }} />
            <select aria-label="Filter activity by type" className="h-10 rounded-md border bg-background px-3 text-sm" value={activityTypeFilter} onChange={(event) => { setActivityTypeFilter(event.target.value); setActivityPage(1) }}>
              <option value="all">All activity types</option>
              {Object.entries(eventLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select aria-label="Filter activity by status" className="h-10 rounded-md border bg-background px-3 text-sm" value={activityStatusFilter} onChange={(event) => { setActivityStatusFilter(event.target.value); setActivityPage(1) }}>
              <option value="all">All statuses</option><option value="started">Started</option><option value="succeeded">Succeeded</option><option value="failed">Failed</option>
            </select>
          </div>

          {activityError && <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{activityError}</p>}
          {activityLoading && activityEvents.length === 0 ? <div className="space-y-3" aria-label="Loading account activity"><div className="h-14 animate-pulse rounded-md bg-muted" /><div className="h-14 animate-pulse rounded-md bg-muted" /><div className="h-14 animate-pulse rounded-md bg-muted" /></div> : activityEvents.map((event) => {
            const target = event.target_email ?? (event.target_user_id ? data.accounts.find((account) => account.id === event.target_user_id)?.email ?? `Account ${event.target_user_id.slice(0, 8)}` : event.details?.targetEmail ?? "Deleted account")
            const actor = event.actor_email ?? (event.actor_user_id ? data.accounts.find((account) => account.id === event.actor_user_id)?.email ?? `Admin ${event.actor_user_id.slice(0, 8)}` : "Former administrator")

            return (
              <div
                key={event.id}
                className="flex flex-col gap-1 border-b pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-md bg-muted p-2">
                    {event.event_type === "email_manually_approved" ? (
                      <KeyRound
                        aria-hidden="true"
                        className="size-4"
                      />
                    ) : event.event_type === "account_deleted" ? (
                      <Trash2
                        aria-hidden="true"
                        className="size-4"
                      />
                    ) : (
                      <UserRound
                        aria-hidden="true"
                        className="size-4"
                      />
                    )}
                  </div>

                  <div>
                    <p className="text-sm font-medium">
                      {eventLabels[event.event_type]}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {actor} · {target}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pl-11 text-xs text-muted-foreground sm:pl-0">
                  <Clock3
                    aria-hidden="true"
                    className="size-3.5"
                  />
                  {dateTime(event.created_at)}

                  <Badge
                    variant={
                      event.status === "succeeded"
                        ? "secondary"
                        : event.status === "failed"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {event.status}
                  </Badge>
                </div>
              </div>
            )
          })}

          {!activityLoading && !activityError && activityEvents.length === 0 && <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">No account activity matches these filters.</p>}

          <div className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground">Page {activityPage} of {activityTotalPages}</p>
            <div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={activityLoading || activityPage <= 1} onClick={() => setActivityPage((page) => Math.max(1, page - 1))}>Previous</Button><Button type="button" size="sm" variant="outline" disabled={activityLoading || activityPage >= activityTotalPages} onClick={() => setActivityPage((page) => Math.min(activityTotalPages, page + 1))}>Next</Button></div>
          </div>
        </CardContent>
      </Card>}
      <Dialog open={invitationOpen} onOpenChange={setInvitationOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create customer account</DialogTitle>
            <DialogDescription>Send a secure invitation. The customer will create their own password.</DialogDescription>
          </DialogHeader>
          <form onSubmit={createInvitation} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2"><Label htmlFor="invite-email">Customer email</Label><Input id="invite-email" type="email" required autoComplete="email" maxLength={254} value={invitationEmail} onChange={(event) => setInvitationEmail(event.target.value)} /></div>
            <div className="grid gap-4 sm:grid-cols-2"><div className="flex flex-col gap-2"><Label htmlFor="invite-name">Customer name <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="invite-name" maxLength={100} value={invitationName} onChange={(event) => setInvitationName(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="invite-company">Company <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="invite-company" maxLength={160} value={invitationCompany} onChange={(event) => setInvitationCompany(event.target.value)} /></div></div>
            <div className="flex flex-col gap-2"><Label htmlFor="invite-role">Initial role <span className="font-normal text-muted-foreground">(optional)</span></Label><select id="invite-role" className="h-10 rounded-md border bg-background px-3 text-sm" value={invitationRole} onChange={(event) => setInvitationRole(event.target.value)}><option value="">Customer account</option>{data.roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select><p className="text-xs text-muted-foreground">Administrator membership cannot be granted through invitations.</p></div>
            <div className="flex flex-col gap-2"><Label htmlFor="invite-message">Invitation message <span className="font-normal text-muted-foreground">(optional)</span></Label><textarea id="invite-message" className="min-h-24 rounded-md border bg-background px-3 py-2 text-sm" maxLength={2000} value={invitationMessage} onChange={(event) => setInvitationMessage(event.target.value)} /></div>
            <Button type="submit" disabled={invitationPending}>{invitationPending ? "Sending invitation…" : "Send invitation"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(editingCustomer)}
        onOpenChange={(open) => {
          if (!open) setEditingCustomerId("")
        }}
      >
        <DialogContent>
          {editingCustomer && (
            <>
              <DialogHeader>
                <DialogTitle>Edit customer</DialogTitle>
                <DialogDescription>
                  Update profile details. Login credentials stay with the account holder.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={saveCustomer} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="customer-edit-name">Name</Label>
                  <Input
                    id="customer-edit-name"
                    maxLength={100}
                    required
                    value={customerName}
                    onChange={(event) => setCustomerName(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="customer-edit-company">Company</Label>
                  <Input
                    id="customer-edit-company"
                    maxLength={160}
                    value={customerCompany}
                    onChange={(event) => setCustomerCompany(event.target.value)}
                  />
                </div>
                <Button type="submit" disabled={customerPending}>
                  {customerPending ? "Saving…" : "Save customer"}
                </Button>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(accessAccount)} onOpenChange={(open) => { if (!open) setAccessAccountId("") }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {accessAccount && <>
            <DialogHeader>
              <DialogTitle>Manage access</DialogTitle>
              <DialogDescription>{accessAccount.email ?? "Account"} · Choose the custom roles this account should have.</DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border bg-muted/30 p-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="font-medium">Account access</span>{accessAccount.isAdmin ? <Badge>Full administrator</Badge> : <Badge variant="outline">Customer account</Badge>}</div>
              <p className="mt-1 text-xs text-muted-foreground">Administrator membership remains separate from custom team roles.</p>
            </div>
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">Custom roles</p>
              {data.roles.map((role) => {
                const assigned = accessAccount.roles.some((item) => item.id === role.id)
                const isPending = pendingId === accessAccount.id
                return <label key={role.id} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition ${assigned ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
                  <input type="checkbox" checked={assigned} disabled={isPending || accessAccount.isDisabled} onChange={() => assignCustomRole(accessAccount, role)} className="mt-1 size-4 accent-primary" />
                  <span className="min-w-0"><span className="block font-medium">{role.name}</span><span className="mt-0.5 block text-xs text-muted-foreground">{role.description || "No description"}</span><span className="mt-1 block text-xs text-muted-foreground">{role.permissions.length} permissions</span></span>
                  {assigned && <Badge variant="secondary" className="ml-auto shrink-0">Assigned</Badge>}
                </label>
              })}
              {data.roles.length === 0 && <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">Create a custom role first.</p>}
            </div>
          </>}
        </DialogContent>
      </Dialog>
      </>}
    </div>
  )
}

function RoleManager({
  initialRoles,
}: {
  initialRoles: AdminRole[]
}) {
  const [roles, setRoles] = useState(initialRoles)
  const [editing, setEditing] = useState<AdminRole | null>(null)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [permissions, setPermissions] = useState<string[]>([])
  const setNotice = useStatusNotice()
  const [pending, setPending] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)

  function startCreate() {
    setEditing(null)
    setName("")
    setDescription("")
    setPermissions([])
    setNotice("")
    setEditorOpen(true)
  }

  function startEdit(role: AdminRole) {
    setEditing(role)
    setName(role.name)
    setDescription(role.description)
    setPermissions(role.permissions)
    setNotice("")
    setEditorOpen(true)
  }

  function togglePermission(permission: string) {
    setPermissions((current) =>
      current.includes(permission)
        ? current.filter((item) => item !== permission)
        : [...current, permission]
    )
  }

  async function saveRole(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setNotice("")

    try {
      const response = await fetch(
        editing
          ? `/api/admin/roles/${editing.id}`
          : "/api/admin/roles",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            description,
            permissions,
          }),
        }
      )

      const result = await response.json().catch(() => null) as
        | { error?: string; role?: AdminRole }
        | null

      if (!response.ok) {
        setNotice(result?.error ?? "Unable to save this role.")
        return
      }

      if (editing) {
        setRoles((current) =>
          current.map((role) =>
            role.id === editing.id
              ? { ...role, name, description, permissions }
              : role
          )
        )
      } else if (result?.role) {
        setRoles((current) =>
          [...current, result.role!].sort((a, b) =>
            a.name.localeCompare(b.name)
          )
        )
      }

      setNotice(editing ? "Role updated." : "Role created.")
      setEditorOpen(false)
    } catch {
      setNotice("Unable to save this role.")
    } finally {
      setPending(false)
    }
  }

  async function deleteRole(role: AdminRole) {
    if (
      role.memberCount > 0 ||
      !window.confirm(`Delete the ${role.name} role?`)
    ) {
      return
    }

    setPending(true)

    try {
      const response = await fetch(
        `/api/admin/roles/${role.id}`,
        { method: "DELETE" }
      )

      const result = await response.json().catch(() => null) as
        | { error?: string }
        | null

      if (!response.ok) {
        setNotice(result?.error ?? "Unable to delete this role.")
        return
      }

      setRoles((current) =>
        current.filter((item) => item.id !== role.id)
      )

      if (editing?.id === role.id) {
        setEditing(null)
        setEditorOpen(false)
      }

      setNotice("Role deleted.")
    } catch {
      setNotice("Unable to delete this role.")
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>Custom roles</CardTitle>
            <CardDescription className="mt-1">
              Create focused access for teams like web design or hosting.
            </CardDescription>
          </div>

          <Button size="sm" onClick={startCreate}>
            + New role
          </Button>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          {roles.map((role) => (
            <div
              key={role.id}
              className="flex items-start justify-between gap-4 rounded-lg border p-4"
            >
              <div className="min-w-0">
                <p className="font-semibold">{role.name}</p>

                <p className="mt-1 text-sm text-muted-foreground">
                  {role.description || "No description"}
                </p>

                <p className="mt-2 text-xs text-muted-foreground">
                  {role.permissions.length} permissions ·{" "}
                  {role.memberCount} assigned{" "}
                  {role.memberCount === 1 ? "account" : "accounts"}
                </p>
              </div>

              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => startEdit(role)}
                >
                  Edit
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending || role.memberCount > 0}
                  onClick={() => deleteRole(role)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}

          {roles.length === 0 && (
            <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Create your first custom role.
            </p>
          )}
        </CardContent>
      </Card>

      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit role" : "New role"}
            </DialogTitle>
            <DialogDescription>
              Choose exactly what this role can see and manage.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={saveRole}
            className="flex flex-col gap-4"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="role-name">Role name</Label>
              <Input
                id="role-name"
                required
                maxLength={80}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Web Design"
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="role-description">Description</Label>
              <Input
                id="role-description"
                maxLength={200}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What this team is responsible for"
              />
            </div>

            <fieldset>
              <legend className="mb-2 text-sm font-medium">
                Permissions
              </legend>

              <div className="grid gap-2 sm:grid-cols-2">
                {rolePermissions.map((permission) => (
                  <label
                    key={permission.id}
                    className="flex items-start gap-3 rounded-md border p-2.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={permissions.includes(permission.id)}
                      onChange={() => togglePermission(permission.id)}
                      className="mt-0.5"
                    />

                    <span>
                      <span className="block font-medium">
                        {permission.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {permission.group}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditorOpen(false)}
              >
                Cancel
              </Button>

              <Button type="submit" disabled={pending}>
                {pending
                  ? "Saving…"
                  : editing
                    ? "Save changes"
                    : "Create role"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
