"use client"

import { useMemo, useState } from "react"
import {
  Check,
  CircleAlert,
  Clock3,
  KeyRound,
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

import type {
  AdminAccount,
  AdminAccountData,
  AdminAccountEvent,
} from "@/components/portal/admin-account-types"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { rolePermissions } from "@/components/portal/admin-role-types"
import type { PortalProfile } from "@/components/portal/customer-dashboard"

type Action = "approve_email" | "disable" | "enable"
type Customer = PortalProfile & { created_at: string }
type AccountChannel = "directory" | "customers" | "roles" | "activity"
const accountChannelValues: AccountChannel[] = ["directory", "customers", "roles", "activity"]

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
  initialCustomers,
  adminUserId,
  onUpdateCustomer,
}: {
  initialData: AdminAccountData
  initialCustomers: Customer[]
  adminUserId: string
  onUpdateCustomer: (id: string, name: string, company: string) => Promise<string | null>
}) {
  const [data, setData] = useState(initialData)
  const [customers, setCustomers] = useState(initialCustomers)
  const [filter, setFilter] = useState("")
  const [pendingId, setPendingId] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState("")
  const [deleteId, setDeleteId] = useState("")
  const [deleteConfirmation, setDeleteConfirmation] = useState("")
  const [channel, setChannel] = useState<AccountChannel>(accountChannelFromUrl)
  const [accessAccountId, setAccessAccountId] = useState("")
  const [selectedCustomerId, setSelectedCustomerId] = useState("")
  const [customerName, setCustomerName] = useState("")
  const [customerCompany, setCustomerCompany] = useState("")
  const [customerPending, setCustomerPending] = useState(false)

  const visibleAccounts = useMemo(() => {
    const normalized = filter.trim().toLowerCase()

    if (!normalized) return data.accounts

    return data.accounts.filter((account) =>
      `${account.email ?? ""} ${account.displayName} ${account.companyName}`
        .toLowerCase()
        .includes(normalized)
    )
  }, [data.accounts, filter])

  const accessAccount = data.accounts.find(
    (account) => account.id === accessAccountId
  )

  const selectedCustomer = customers.find(
    (customer) => customer.id === selectedCustomerId
  )

  async function refreshAccounts() {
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
    setCustomers(result.accounts.map((account) => ({
      id: account.id,
      display_name: account.displayName,
      company_name: account.companyName,
      email: account.email,
      created_at: account.createdAt,
    })))
  }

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

  function selectCustomer(customer: Customer) {
    setSelectedCustomerId(customer.id)
    setCustomerName(customer.display_name)
    setCustomerCompany(customer.company_name)
  }

  async function saveCustomer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedCustomerId) return
    setCustomerPending(true)
    setNotice("")
    const error = await onUpdateCustomer(selectedCustomerId, customerName, customerCompany)
    if (error) {
      setNotice(error)
    } else {
      setCustomers((current) => current.map((customer) => customer.id === selectedCustomerId ? { ...customer, display_name: customerName.trim(), company_name: customerCompany.trim() } : customer))
      setNotice("Customer details saved.")
    }
    setCustomerPending(false)
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-lg border bg-background p-1.5">
        <nav aria-label="Account management" className="flex flex-wrap gap-1">
          {([
            ["directory", "Account directory"],
            ["customers", "Customer accounts"],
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
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>Account directory</CardTitle>
            <CardDescription className="mt-1">
              Assign roles, manage access, and review email verification.
            </CardDescription>
          </div>

          <div className="flex w-full items-center gap-2 sm:max-w-lg">
            <Search
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />

            <Input
              aria-label="Search accounts"
              placeholder="Search by email, name, or company"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            />

            <Button
              size="sm"
              variant="outline"
              disabled={refreshing}
              onClick={refreshNow}
            >
              <RefreshCw
                aria-hidden="true"
                data-icon="inline-start"
              />
              {refreshing ? "Refreshing…" : "Refresh"}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {notice && (
            <p
              role="status"
              aria-live="polite"
              className="rounded-md border bg-muted/50 px-3 py-2 text-sm"
            >
              {notice}
            </p>
          )}

          {visibleAccounts.map((account) => {
            const isSelf = account.id === adminUserId
            const expectedEmail = account.email ?? account.id
            const isPending = pendingId === account.id

            return (
              <article
                key={account.id}
                className="rounded-lg border bg-background p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="break-all font-semibold">
                        {account.email ?? "Email unavailable"}
                      </h3>

                      <Badge
                        variant={
                          account.isDisabled
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {account.isDisabled ? "Disabled" : "Active"}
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

                    </div>

                    {(account.displayName || account.companyName) && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {[account.displayName, account.companyName]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}

                    <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span>Created {dateTime(account.createdAt)}</span>
                      <span>
                        Last sign-in{" "}
                        {account.lastSignInAt
                          ? dateTime(account.lastSignInAt)
                          : "Never"}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 xl:justify-end">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-medium text-muted-foreground">Access</span>
                      {account.isAdmin && <Badge variant="default">Full administrator</Badge>}
                      {account.roles.slice(0, 2).map((role) => <Badge key={role.id} variant="outline">{role.name}</Badge>)}
                      {account.roles.length > 2 && <span className="text-xs text-muted-foreground">+{account.roles.length - 2} more</span>}
                      {!account.isAdmin && account.roles.length === 0 && <span className="text-xs text-muted-foreground">No custom roles</span>}
                    </div>
                    <Button size="sm" variant="outline" disabled={isSelf || account.isDisabled || isPending} onClick={() => setAccessAccountId(account.id)}>Manage access</Button>

                    {isSelf && (
                      <span className="sr-only">
                        Your own account roles cannot be changed here.
                      </span>
                    )}

                    {!account.emailConfirmedAt && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending || account.isDisabled}
                        onClick={() =>
                          performAction(account, "approve_email")
                        }
                      >
                        <Check
                          aria-hidden="true"
                          data-icon="inline-start"
                        />
                        Approve email
                      </Button>
                    )}

                    {account.isDisabled ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending}
                        onClick={() =>
                          performAction(account, "enable")
                        }
                      >
                        <ShieldCheck
                          aria-hidden="true"
                          data-icon="inline-start"
                        />
                        Enable
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={
                          isSelf || account.isAdmin || isPending
                        }
                        onClick={() =>
                          performAction(account, "disable")
                        }
                      >
                        <ShieldOff
                          aria-hidden="true"
                          data-icon="inline-start"
                        />
                        Disable
                      </Button>
                    )}

                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={isSelf || isPending}
                      onClick={() => {
                        setDeleteId(
                          deleteId === account.id ? "" : account.id
                        )
                        setDeleteConfirmation("")
                      }}
                    >
                      <Trash2
                        aria-hidden="true"
                        data-icon="inline-start"
                      />
                      Delete
                    </Button>
                  </div>
                </div>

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
                          This cannot be undone. It will also delete this
                          customer&apos;s profile, projects, invoices, and
                          login sessions. Type{" "}
                          <span className="font-medium text-foreground">
                            {expectedEmail}
                          </span>{" "}
                          to confirm.
                        </p>
                      </div>
                    </div>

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

      {channel === "customers" && <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader><CardTitle>Customer accounts</CardTitle><CardDescription>Registered customer accounts and contact details.</CardDescription></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {customers.map((customer) => <button key={customer.id} type="button" onClick={() => selectCustomer(customer)} className={`flex w-full flex-col items-start gap-1 rounded-lg border p-4 text-left transition sm:flex-row sm:items-center sm:justify-between ${selectedCustomerId === customer.id ? "border-primary bg-muted" : "hover:bg-muted/50"}`}><span><span className="block font-medium">{customer.display_name || "Unnamed customer"}</span><span className="text-sm text-muted-foreground">{customer.email}</span></span><span className="text-sm text-muted-foreground">{customer.company_name || "Individual client"}</span></button>)}
            {customers.length === 0 && <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">No customer accounts yet.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Edit customer</CardTitle><CardDescription>Update profile details. Login credentials stay with the account holder.</CardDescription></CardHeader>
          <CardContent>{selectedCustomer ? <form onSubmit={saveCustomer} className="flex flex-col gap-4"><div className="flex flex-col gap-2"><Label htmlFor="customer-edit-name">Name</Label><Input id="customer-edit-name" maxLength={100} required value={customerName} onChange={(event) => setCustomerName(event.target.value)} /></div><div className="flex flex-col gap-2"><Label htmlFor="customer-edit-company">Company</Label><Input id="customer-edit-company" maxLength={160} value={customerCompany} onChange={(event) => setCustomerCompany(event.target.value)} /></div><Button type="submit" disabled={customerPending}>Save customer</Button></form> : <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">Select a customer to edit profile details.</p>}</CardContent>
        </Card>
      </div>}

      {channel === "activity" && <Card>
        <CardHeader>
          <CardTitle>Recent account activity</CardTitle>
          <CardDescription>
            Administrator actions are recorded for review.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-3">
          {data.events.map((event) => {
            const target = event.target_user_id
              ? data.accounts.find(
                  (account) => account.id === event.target_user_id
                )?.email ??
                `Account ${event.target_user_id.slice(0, 8)}`
              : event.details?.targetEmail ?? "Deleted account"

            const actor = event.actor_user_id
              ? data.accounts.find(
                  (account) => account.id === event.actor_user_id
                )?.email ??
                `Admin ${event.actor_user_id.slice(0, 8)}`
              : "Former administrator"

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

          {data.events.length === 0 && (
            <p className="py-4 text-sm text-muted-foreground">
              No account actions recorded yet.
            </p>
          )}
        </CardContent>
      </Card>}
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
  const [notice, setNotice] = useState("")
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
          {notice && (
            <p role="status" className="rounded-md border bg-muted/50 px-3 py-2 text-sm">
              {notice}
            </p>
          )}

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
