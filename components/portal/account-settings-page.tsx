"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { ArrowLeft, LogOut, UserRound } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasskeySettings } from "@/components/portal/passkey-settings"
import { MfaSettings } from "@/components/portal/mfa-settings"

export function AccountSettingsPage({ userId, email, initialName, initialCompany, isAdmin }: { userId: string; email: string; initialName: string; initialCompany: string; isAdmin: boolean }) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [company, setCompany] = useState(initialCompany)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setMessage("")
    const { error: updateError } = await createClient().from("profiles").update({ display_name: name.trim(), company_name: company.trim() }).eq("id", userId)
    if (updateError) setError("We couldn’t save your profile.")
    else setMessage("Profile updated.")
    setPending(false)
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError(""); setMessage("")
    if (newPassword.length < 8 || newPassword !== confirmPassword) { setError("Use a password with at least 8 characters and make sure both new password fields match."); setPending(false); return }
    const supabase = createClient()
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
    if (authError) setError("Your current password could not be verified.")
    else {
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword })
      if (updateError) setError("We couldn’t update your password.")
      else { setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setMessage("Password updated.") }
    }
    setPending(false)
  }

  async function signOut() { await createClient().auth.signOut(); router.replace("/login") }

  return <main className="min-h-screen bg-muted/40 text-foreground"><div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
    <Button variant="ghost" className="mb-6 -ml-3" onClick={() => router.push(isAdmin ? "/admin" : "/portal")}><ArrowLeft aria-hidden="true" data-icon="inline-start" />Back to {isAdmin ? "Operations" : "Portal"}</Button>
    <div className="mb-8"><p className="text-sm font-semibold text-primary">ACCOUNT</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Account settings</h1><p className="mt-2 text-muted-foreground">Manage your profile, sign-in methods, and account security.</p></div>
    <div className="space-y-6">
      <Card><CardHeader><div className="flex items-start gap-3"><span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><UserRound aria-hidden="true" className="size-5" /></span><div><CardTitle>Profile</CardTitle><CardDescription className="mt-1">Information associated with your Tsunami account.</CardDescription></div></div></CardHeader><CardContent><form onSubmit={saveProfile} className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="settings-name">Name</Label><Input id="settings-name" className="mt-2" value={name} onChange={(event) => setName(event.target.value)} /></div><div><Label htmlFor="settings-company">Company</Label><Input id="settings-company" className="mt-2" value={company} onChange={(event) => setCompany(event.target.value)} /></div><div><Label htmlFor="settings-email">Email address</Label><Input id="settings-email" className="mt-2" value={email} readOnly /></div><div className="flex items-end"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button></div></form></CardContent></Card>
      <Card><CardHeader><CardTitle>Password</CardTitle><CardDescription>Change the password used for email sign-in. Passkeys and TOTP are separate authentication methods.</CardDescription></CardHeader><CardContent><form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2"><div><Label htmlFor="settings-current-password">Current password</Label><Input id="settings-current-password" className="mt-2" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div><div /><div><Label htmlFor="settings-new-password">New password</Label><Input id="settings-new-password" className="mt-2" type="password" autoComplete="new-password" required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></div><div><Label htmlFor="settings-confirm-password">Confirm new password</Label><Input id="settings-confirm-password" className="mt-2" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div><Button type="submit" disabled={pending} className="w-fit">Update password</Button></form></CardContent></Card>
      <PasskeySettings />
      <MfaSettings email={email} />
      <Card><CardHeader><CardTitle>Security</CardTitle><CardDescription>Review the authentication methods available to this account and end the current session.</CardDescription></CardHeader><CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{email}</p><p className="text-sm text-muted-foreground">{isAdmin ? "Administrator account" : "Customer account"}</p></div><Button variant="outline" onClick={() => void signOut}><LogOut aria-hidden="true" data-icon="inline-start" />Sign out</Button></CardContent></Card>
      {(message || error) && <p role={error ? "alert" : "status"} className={error ? "text-sm text-destructive" : "text-sm"}>{error || message}</p>}
    </div>
  </div></main>
}
