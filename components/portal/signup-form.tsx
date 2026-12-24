"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, MailCheck, ShieldCheck, Waves } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

function getSignUpMessage(error: unknown) {
  const { code, status } = (error ?? {}) as { code?: string; status?: number }
  if (code === "weak_password") return "Please choose a stronger password."
  if (code === "email_address_invalid") return "Please enter a valid email address."
  if (code === "email_address_not_authorized") return "We can’t send confirmation email to that address. Please contact us for help."
  if (code === "over_email_send_rate_limit" || status === 429) return "Too many attempts. Please wait before retrying. If you already submitted signup, check your inbox or try signing in."
  return "We couldn’t create your account. Please check your details and try again."
}

type PendingProject = {
  firstName: string
  lastName: string
  email: string
  company: string
  projectType: string
  budget: string
  message: string
}

function projectTypeLabel(value: string) {
  return ({
    "new-website": "New Website Design",
    redesign: "Website Redesign",
    ecommerce: "E-Commerce Store",
    hosting: "Web Hosting",
    maintenance: "Website Maintenance",
    other: "Website Project",
  } as Record<string, string>)[value] ?? "Website Project"
}

export function SignupForm() {
  const [displayName, setDisplayName] = useState("")
  const [companyName, setCompanyName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmation, setConfirmation] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [complete, setComplete] = useState(false)
  const [resendPending, setResendPending] = useState(false)
  const [resendMessage, setResendMessage] = useState("")
  const [pendingProject, setPendingProject] = useState<PendingProject | null>(null)
  const submissionInFlight = useRef(false)

  useEffect(() => {
    const stored = window.sessionStorage.getItem("pendingProject")
    if (!stored) return
    try {
      const project = JSON.parse(stored) as PendingProject
      setPendingProject(project)
      setDisplayName(`${project.firstName} ${project.lastName}`.trim())
      setCompanyName(project.company)
      setEmail(project.email)
    } catch {
      window.sessionStorage.removeItem("pendingProject")
    }
  }, [])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submissionInFlight.current) return

    submissionInFlight.current = true
    setPending(true)
    setMessage("")

    try {
      if (password.length < 8) {
        setMessage("Use at least 8 characters for your password.")
        return
      }
      if (password !== confirmation) {
        setMessage("Passwords do not match.")
        return
      }
      const supabase = createClient()
      const project = pendingProject ? {
        name: projectTypeLabel(pendingProject.projectType),
        description: [
          pendingProject.message,
          `Project type: ${projectTypeLabel(pendingProject.projectType)}`,
          pendingProject.budget ? `Budget: ${pendingProject.budget}` : "",
        ].filter(Boolean).join("\n\n"),
        due_date: null,
        source: "contact_form",
        project_type: pendingProject.projectType,
        budget: pendingProject.budget,
        requestId: crypto.randomUUID(),
      } : null
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: new URL("/auth/callback", window.location.origin).toString(),
          data: { display_name: displayName.trim(), company_name: companyName.trim(), pending_project: project },
        },
      })

      if (error) setMessage(getSignUpMessage(error))
      else {
        window.sessionStorage.removeItem("pendingProject")
        setComplete(true)
      }
    } catch {
      setMessage("We couldn’t reach the account service. Please check your connection and try again.")
    } finally {
      submissionInFlight.current = false
      setPending(false)
    }
  }

  async function resendVerification() {
    setResendPending(true)
    setResendMessage("")
    const { error } = await createClient().auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: new URL("/auth/callback", window.location.origin).toString() },
    })
    setResendMessage(error ? getSignUpMessage(error) : "A new verification email is on its way.")
    setResendPending(false)
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(37,99,235,0.08),transparent_35%),#f8fafc] px-4 py-6 text-foreground sm:px-6 lg:px-10 lg:py-8">
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-7xl flex-col">
        <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-semibold transition hover:text-primary"><ArrowLeft aria-hidden="true" className="size-4" />Tsunami Development</Link>
        <div className="grid flex-1 items-center gap-10 py-8 sm:py-12 md:grid-cols-[minmax(0,1.08fr)_minmax(440px,500px)] md:gap-12 lg:gap-20 lg:py-14">
          <section className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/[0.08] via-background/80 to-background px-7 py-10 shadow-sm sm:px-10 sm:py-14 lg:px-14 lg:py-16">
            <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full border-[34px] border-primary/[0.06]" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 size-72 rounded-full border-[26px] border-primary/[0.05]" />
            <div className="relative">
              <div className="mb-9 inline-flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20"><Waves aria-hidden="true" className="size-6" /></div>
              <p className="mb-4 text-xs font-bold uppercase tracking-[0.22em] text-primary">Client services</p>
              <h1 className="max-w-xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">A clearer view of your project.</h1>
              <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">Your client portal brings project progress, updates, invoices, and important information together in one secure place.</p>
              <div className="mt-12 flex flex-col gap-4 border-t border-primary/10 pt-7 text-sm text-muted-foreground sm:flex-row sm:items-center sm:gap-8"><span className="inline-flex items-center gap-2"><ShieldCheck aria-hidden="true" className="size-4 text-primary" />Secure client access</span><span className="inline-flex items-center gap-2"><LockKeyhole aria-hidden="true" className="size-4 text-primary" />Private by account</span></div>
            </div>
          </section>

          <Card className="mx-auto w-full max-w-lg rounded-2xl border-border/80 bg-background/95 shadow-2xl shadow-primary/10 backdrop-blur-sm">
            <CardHeader className="gap-3 px-7 pb-6 pt-8 sm:px-9 sm:pt-9"><CardTitle className="text-3xl tracking-tight">Create your account</CardTitle><CardDescription className="text-base">Start with a secure client login for your Tsunami projects.</CardDescription></CardHeader>
            <CardContent className="px-7 pb-8 sm:px-9">
              {complete ? (
                <div role="status" className="flex flex-col gap-5 rounded-xl border border-primary/15 bg-primary/5 p-5 sm:p-6">
                  <span className="inline-flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary"><MailCheck aria-hidden="true" className="size-5" /></span>
                  <div><p className="text-lg font-semibold">Check your inbox</p><p className="mt-2 text-sm leading-relaxed text-muted-foreground">We sent a verification email to <span className="font-medium text-foreground">{email}</span>. Open it and click the confirmation link to finish setting up your client account.</p></div>
                  {resendMessage && <p role={resendMessage.includes("couldn’t") ? "alert" : "status"} className={resendMessage.includes("couldn’t") ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{resendMessage}</p>}
                  <div className="flex flex-col gap-2 sm:flex-row"><Button type="button" disabled={resendPending} onClick={() => void resendVerification()}>{resendPending ? "Sending…" : "Resend verification email"}</Button><Button asChild variant="outline"><Link href="/login">Return to sign in</Link></Button></div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="grid gap-4 sm:grid-cols-2"><div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="display-name">Your name</Label><Input id="display-name" className="h-11" autoComplete="name" maxLength={100} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" /></div><div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="company-name">Company <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="company-name" className="h-11" autoComplete="organization" maxLength={160} value={companyName} onChange={(event) => setCompanyName(event.target.value)} placeholder="Company name" /></div><div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="signup-email">Email address</Label><Input id="signup-email" className="h-11" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></div><div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="signup-password">Password</Label><div className="relative"><Input id="signup-password" className="h-11 pr-12" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Create a secure password" /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((current) => !current)} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition hover:text-foreground">{showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}</button></div><p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><CheckCircle2 aria-hidden="true" className="size-3.5" />At least 8 characters</p></div><div className="flex flex-col gap-2 sm:col-span-2"><Label htmlFor="signup-confirmation">Confirm password</Label><div className="relative"><Input id="signup-confirmation" className="h-11 pr-12" type={showConfirmation ? "text" : "password"} autoComplete="new-password" minLength={8} required aria-invalid={confirmation.length > 0 && password !== confirmation} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} placeholder="Re-enter your password" /><button type="button" aria-label={showConfirmation ? "Hide confirmation password" : "Show confirmation password"} onClick={() => setShowConfirmation((current) => !current)} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition hover:text-foreground">{showConfirmation ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}</button></div>{confirmation.length > 0 && password !== confirmation && <p role="alert" className="text-sm text-destructive">Passwords do not match.</p>}</div></div>
                  {message && <p role="alert" className="rounded-md border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">{message}</p>}
                  <Button type="submit" disabled={pending} className="mt-2 h-11 w-full">{pending ? "Creating account…" : "Create account"}{!pending && <ArrowRight aria-hidden="true" data-icon="inline-end" />}</Button>
                </form>
              )}
              {!complete && <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">Sign in</Link></p>}
            </CardContent>
          </Card>
        </div>
        <footer className="flex items-center justify-between border-t py-5 text-xs text-muted-foreground"><span>© {new Date().getFullYear()} Tsunami Development</span><Link href="/" className="inline-flex items-center gap-1.5 transition hover:text-foreground"><ArrowLeft aria-hidden="true" className="size-3.5" />Back to website</Link></footer>
      </div>
    </main>
  )
}
