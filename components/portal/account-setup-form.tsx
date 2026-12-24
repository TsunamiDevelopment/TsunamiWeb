"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, CheckCircle2, LockKeyhole, ShieldCheck, Waves } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function AccountSetupForm({ invitationMessage = "", initialName = "", initialCompany = "" }: { invitationMessage?: string; initialName?: string; initialCompany?: string }) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [company, setCompany] = useState(initialCompany)
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const passwordsMismatch = confirmation.length > 0 && password !== confirmation

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (password.length < 8) return setError("Use at least 8 characters.")
    if (password !== confirmation) return setError("Passwords do not match.")
    if (!name.trim()) return setError("Enter your name to continue.")
    setPending(true); setError("")
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setError("Your invitation session is no longer valid. Please reopen the invitation."); setPending(false); return }
    const { error: profileError } = await supabase.from("profiles").update({ display_name: name.trim(), company_name: company.trim() }).eq("id", user.id)
    if (profileError) { setError("We couldn’t save your account details. Please try again."); setPending(false); return }
    const { error: updateError } = await supabase.auth.updateUser({ password })
    if (updateError) { setError("We couldn’t establish your password. Please reopen the invitation."); setPending(false); return }
    const response = await fetch("/api/auth/complete-invitation", { method: "POST" })
    if (!response.ok) { const result = await response.json().catch(() => null) as { error?: string } | null; setError(result?.error ?? "Unable to finish account setup."); setPending(false); return }
    const result = await response.json().catch(() => null) as { hasInquiry?: boolean } | null
    router.replace(result?.hasInquiry ? "/portal/onboarding" : "/portal")
    router.refresh()
  }

  return (
    <main className="min-h-screen bg-muted/40 text-foreground">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-3 text-sm font-semibold transition hover:text-primary">
            <span className="inline-flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
              <Waves aria-hidden="true" className="size-5" />
            </span>
            <span>Tsunami <span className="font-normal text-muted-foreground">Development</span></span>
          </Link>
          <span className="hidden text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground sm:inline">Client account setup</span>
        </header>

        <div className="grid flex-1 items-center gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-20 lg:py-16">
          <section className="relative overflow-hidden rounded-2xl border bg-primary px-6 py-8 text-primary-foreground shadow-xl shadow-primary/10 sm:px-10 sm:py-12">
            <div className="pointer-events-none absolute -right-20 -top-24 size-72 rounded-full border-[28px] border-white/10" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 size-64 rounded-full border-[22px] border-white/10" />
            <div className="relative max-w-lg">
              <span className="mb-8 inline-flex size-12 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
                <ShieldCheck aria-hidden="true" className="size-6" />
              </span>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-white/70">You&apos;re invited</p>
              <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">Welcome to Tsunami Development.</h1>
              <p className="mt-5 max-w-md text-pretty leading-relaxed text-white/80">Your account is ready. Create a password to securely finish setup and access your client portal.</p>
              <div className="mt-10 space-y-4 border-t border-white/15 pt-6 text-sm text-white/85">
                <div className="flex items-center gap-3"><CheckCircle2 aria-hidden="true" className="size-4 text-white/70" />Your invitation has been verified</div>
                <div className="flex items-center gap-3"><LockKeyhole aria-hidden="true" className="size-4 text-white/70" />Your password is encrypted by Supabase Auth</div>
                <div className="flex items-center gap-3"><Waves aria-hidden="true" className="size-4 text-white/70" />Your projects and billing in one place</div>
              </div>
            </div>
          </section>

          <Card className="border-border/80 bg-background shadow-xl shadow-primary/5">
            <CardHeader className="gap-3 pb-5">
              <div className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><LockKeyhole aria-hidden="true" className="size-5" /></div>
              <div><CardTitle className="text-2xl">Create your password</CardTitle><CardDescription className="mt-2">This is the final step to activate your Tsunami account.</CardDescription></div>
            </CardHeader>
            <CardContent>
              {invitationMessage && <div className="mb-5 rounded-lg border border-primary/15 bg-primary/5 px-4 py-3"><p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">A message from your Tsunami team</p><p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">{invitationMessage}</p></div>}
              <form onSubmit={submit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2"><Label htmlFor="setup-name">Your name</Label><Input id="setup-name" type="text" autoComplete="name" maxLength={100} required value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" /><p className="text-xs text-muted-foreground">This name will be used on your Tsunami account.</p></div>
                <div className="flex flex-col gap-2"><Label htmlFor="setup-company">Company <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="setup-company" type="text" autoComplete="organization" maxLength={160} value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company name" /></div>
                <div className="flex flex-col gap-2"><Label htmlFor="setup-password">Password</Label><Input id="setup-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Create a secure password" /><p className="text-xs text-muted-foreground">Use at least 8 characters.</p></div>
                <div className="flex flex-col gap-2"><Label htmlFor="setup-confirmation">Confirm password</Label><Input id="setup-confirmation" type="password" autoComplete="new-password" minLength={8} required aria-invalid={passwordsMismatch} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Re-enter your password" />{passwordsMismatch && <p role="alert" className="text-sm text-destructive">Passwords do not match.</p>}</div>
                {error && <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={pending} className="mt-1 w-full">{pending ? "Activating your account…" : "Create password and continue"}</Button>
              </form>
              <p className="mt-6 border-t pt-4 text-center text-xs leading-relaxed text-muted-foreground">By continuing, you&apos;ll be taken to your secure client portal.</p>
            </CardContent>
          </Card>
        </div>

        <footer className="flex items-center justify-between border-t py-5 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} Tsunami Development</span>
          <Link href="/" className="inline-flex items-center gap-1.5 transition hover:text-foreground"><ArrowLeft aria-hidden="true" className="size-3.5" />Back to website</Link>
        </footer>
      </div>
    </main>
  )
}
