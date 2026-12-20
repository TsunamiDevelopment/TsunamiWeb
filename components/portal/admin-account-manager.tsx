"use client"

import { useMemo, useState } from "react"
import { Check, CircleAlert, Clock3, KeyRound, RefreshCw, Search, ShieldCheck, ShieldOff, Trash2, UserRound } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AdminAccount, AdminAccountData, AdminAccountEvent } from "@/components/portal/admin-account-types"

type RoleChoice = "admin" | "customer"
type Action = "make_admin" | "make_customer" | "approve_email" | "disable" | "enable"

const eventLabels: Record<AdminAccountEvent["event_type"], string> = {
  role_assigned: "Administrator role assigned",
  role_removed: "Administrator role removed",
  email_manually_approved: "Email manually approved",
  account_disabled: "Account disabled",
  account_enabled: "Account enabled",
  account_deleted: "Account deleted",
}

const dateTime = (value: string) => new Date(value).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })

export function AdminAccountManager({ initialData, adminUserId }: { initialData: AdminAccountData; adminUserId: string }) {
  const [data, setData] = useState(initialData)
  const [roleChoices, setRoleChoices] = useState<Record<string, RoleChoice>>(() => Object.fromEntries(initialData.accounts.map((account) => [account.id, account.isAdmin ? "admin" : "customer"])))
  const [filter, setFilter] = useState("")
  const [pendingId, setPendingId] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [notice, setNotice] = useState("")
  const [deleteId, setDeleteId] = useState("")
  const [deleteConfirmation, setDeleteConfirmation] = useState("")

  const visibleAccounts = useMemo(() => {
    const normalized = filter.trim().toLowerCase()
    if (!normalized) return data.accounts
    return data.accounts.filter((account) => `${account.email ?? ""} ${account.displayName} ${account.companyName}`.toLowerCase().includes(normalized))
  }, [data.accounts, filter])

  async function refreshAccounts() {
    const response = await fetch("/api/admin/users", { cache: "no-store" })
    const result = await response.json().catch(() => null) as AdminAccountData | { error?: string } | null
    if (!response.ok || !result || !("accounts" in result)) throw new Error(result && "error" in result ? result.error ?? "Unable to refresh accounts." : "Unable to refresh accounts.")
    setData(result)
    setRoleChoices(Object.fromEntries(result.accounts.map((account) => [account.id, account.isAdmin ? "admin" : "customer"])))
  }

  async function refreshNow() {
    setRefreshing(true)
    setNotice("")
    try {
      await refreshAccounts()
      setNotice("Account list refreshed.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to refresh accounts.")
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
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "Unable to complete the account action.")
      await refreshAccounts()
      setNotice(action === "make_admin" ? "Administrator role assigned." : action === "make_customer" ? "Customer role assigned." : action === "approve_email" ? "Email approved. The account can now sign in." : action === "disable" ? "Account disabled." : "Account enabled.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to complete the account action.")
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
      const response = await fetch(`/api/admin/users/${account.id}`, { method: "DELETE" })
      const result = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(result?.error ?? "Unable to delete this account.")
      await refreshAccounts()
      setDeleteId("")
      setDeleteConfirmation("")
      setNotice("Account permanently deleted.")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to delete this account.")
    } finally {
      setPendingId("")
    }
  }

  return <div className="flex flex-col gap-6">
    <Card>
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><CardTitle>Account directory</CardTitle><CardDescription className="mt-1">Assign roles, manage access, and review email verification.</CardDescription></div>
        <div className="flex w-full items-center gap-2 sm:max-w-lg"><Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><Input aria-label="Search accounts" placeholder="Search by email, name, or company" value={filter} onChange={(event) => setFilter(event.target.value)} /><Button size="sm" variant="outline" disabled={refreshing} onClick={refreshNow}><RefreshCw aria-hidden="true" data-icon="inline-start" />{refreshing ? "Refreshing…" : "Refresh"}</Button></div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {notice && <p role="status" aria-live="polite" className="rounded-md border bg-muted/50 px-3 py-2 text-sm">{notice}</p>}
        {visibleAccounts.map((account) => {
          const isSelf = account.id === adminUserId
          const expectedEmail = account.email ?? account.id
          const roleChoice = roleChoices[account.id] ?? (account.isAdmin ? "admin" : "customer")
          const isPending = pendingId === account.id
          return <article key={account.id} className="rounded-lg border bg-background p-4 sm:p-5">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="break-all font-semibold">{account.email ?? "Email unavailable"}</h3>
                  <Badge variant={account.isAdmin ? "default" : "outline"}>{account.isAdmin ? "Administrator" : "Customer"}</Badge>
                  <Badge variant={account.isDisabled ? "destructive" : "secondary"}>{account.isDisabled ? "Disabled" : "Active"}</Badge>
                  <Badge variant={account.emailConfirmedAt ? "secondary" : "outline"}>{account.emailConfirmedAt ? "Email confirmed" : "Email pending"}</Badge>
                </div>
                {(account.displayName || account.companyName) && <p className="mt-1 text-sm text-muted-foreground">{[account.displayName, account.companyName].filter(Boolean).join(" · ")}</p>}
                <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"><span>Created {dateTime(account.createdAt)}</span><span>Last sign-in {account.lastSignInAt ? dateTime(account.lastSignInAt) : "Never"}</span></p>
              </div>

              <div className="flex flex-wrap items-end gap-2 xl:justify-end">
                <div className="flex min-w-36 flex-col gap-1.5">
                  <Label htmlFor={`role-${account.id}`} className="text-xs text-muted-foreground">Account type</Label>
                  <select id={`role-${account.id}`} aria-label={`Account type for ${account.email ?? account.id}`} className="h-9 rounded-md border bg-background px-3 text-sm" value={roleChoice} disabled={isSelf || account.isDisabled || isPending} onChange={(event) => setRoleChoices((current) => ({ ...current, [account.id]: event.target.value as RoleChoice }))}>
                    <option value="customer">Customer</option><option value="admin">Administrator</option>
                  </select>
                </div>
                <Button size="sm" variant="outline" disabled={isSelf || account.isDisabled || isPending || roleChoice === (account.isAdmin ? "admin" : "customer")} onClick={() => performAction(account, roleChoice === "admin" ? "make_admin" : "make_customer")}>{isPending ? "Saving…" : "Save role"}</Button>
                {isSelf && <span className="sr-only">Your own account role cannot be changed here.</span>}
                {!account.emailConfirmedAt && <Button size="sm" variant="outline" disabled={isPending || account.isDisabled} onClick={() => performAction(account, "approve_email")}><Check aria-hidden="true" data-icon="inline-start" />Approve email</Button>}
                {account.isDisabled ? <Button size="sm" variant="outline" disabled={isPending} onClick={() => performAction(account, "enable")}><ShieldCheck aria-hidden="true" data-icon="inline-start" />Enable</Button> : <Button size="sm" variant="outline" disabled={isSelf || account.isAdmin || isPending} onClick={() => performAction(account, "disable")}><ShieldOff aria-hidden="true" data-icon="inline-start" />Disable</Button>}
                <Button size="sm" variant="destructive" disabled={isSelf || isPending} onClick={() => { setDeleteId(deleteId === account.id ? "" : account.id); setDeleteConfirmation("") }}><Trash2 aria-hidden="true" data-icon="inline-start" />Delete</Button>
              </div>
            </div>

            {account.isAdmin && !isSelf && !account.isDisabled && <p className="mt-3 text-xs text-muted-foreground">Remove the administrator role before disabling this account.</p>}
            {account.isDisabled && <p className="mt-3 text-xs text-muted-foreground">Sign-in and Supabase data access are blocked until this account is enabled.</p>}

            {deleteId === account.id && <div className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-4">
              <div className="flex gap-3"><CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-destructive" /><div className="min-w-0"><h4 className="font-semibold">Permanently delete this account?</h4><p className="mt-1 text-sm leading-relaxed text-muted-foreground">This cannot be undone. It will also delete this customer&apos;s profile, projects, invoices, and login sessions. Type <span className="font-medium text-foreground">{expectedEmail}</span> to confirm.</p></div></div>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end"><div className="flex-1"><Label htmlFor={`delete-confirm-${account.id}`}>Confirm account email</Label><Input id={`delete-confirm-${account.id}`} autoComplete="off" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} /></div><Button variant="destructive" disabled={isPending || deleteConfirmation !== expectedEmail} onClick={() => deleteAccount(account)}>{isPending ? "Deleting…" : "Permanently delete"}</Button><Button variant="outline" disabled={isPending} onClick={() => { setDeleteId(""); setDeleteConfirmation("") }}>Cancel</Button></div>
            </div>}
          </article>
        })}
        {visibleAccounts.length === 0 && <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">{data.accounts.length ? "No accounts match your search." : "No accounts are registered yet."}</p>}
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Recent account activity</CardTitle><CardDescription>Administrator actions are recorded for review.</CardDescription></CardHeader>
      <CardContent className="flex flex-col gap-3">
        {data.events.map((event) => {
          const target = event.target_user_id ? data.accounts.find((account) => account.id === event.target_user_id)?.email ?? `Account ${event.target_user_id.slice(0, 8)}` : event.details?.targetEmail ?? "Deleted account"
          const actor = event.actor_user_id ? data.accounts.find((account) => account.id === event.actor_user_id)?.email ?? `Admin ${event.actor_user_id.slice(0, 8)}` : "Former administrator"
          return <div key={event.id} className="flex flex-col gap-1 border-b pb-3 last:border-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><div className="mt-0.5 rounded-md bg-muted p-2">{event.event_type === "email_manually_approved" ? <KeyRound aria-hidden="true" className="size-4" /> : event.event_type === "account_deleted" ? <Trash2 aria-hidden="true" className="size-4" /> : <UserRound aria-hidden="true" className="size-4" />}</div><div><p className="text-sm font-medium">{eventLabels[event.event_type]}</p><p className="text-xs text-muted-foreground">{actor} · {target}</p></div></div><div className="flex items-center gap-2 pl-11 text-xs text-muted-foreground sm:pl-0"><Clock3 aria-hidden="true" className="size-3.5" />{dateTime(event.created_at)}<Badge variant={event.status === "succeeded" ? "secondary" : event.status === "failed" ? "destructive" : "outline"}>{event.status}</Badge></div></div>
        })}
        {data.events.length === 0 && <p className="py-4 text-sm text-muted-foreground">No account actions recorded yet.</p>}
      </CardContent>
    </Card>
  </div>
}
