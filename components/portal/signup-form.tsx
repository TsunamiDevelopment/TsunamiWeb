"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Waves } from "lucide-react"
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
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [complete, setComplete] = useState(false)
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
          emailRedirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`,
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

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col">
        <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-semibold transition hover:text-primary"><ArrowLeft aria-hidden="true" className="size-4" /> Tsunami Development</Link>
        <div className="grid flex-1 items-center gap-8 py-8 md:grid-cols-[minmax(0,1fr)_minmax(360px,410px)] md:gap-8 md:py-12 lg:gap-12">
          <section className="mx-auto w-full max-w-xl">
            <div className="mb-8 inline-flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Waves aria-hidden="true" className="size-6" /></div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-primary">Client services</p>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">A clearer view of your project.</h1>
            <p className="mt-5 max-w-lg text-pretty leading-relaxed text-muted-foreground">Create your client account to keep project updates and invoices within easy reach.</p>
          </section>
          <Card className="mx-auto w-full max-w-md border-border/80 shadow-xl shadow-primary/5">
            <CardHeader><CardTitle className="text-2xl">Create account</CardTitle><CardDescription>Set up your secure client login.</CardDescription></CardHeader>
            <CardContent>
              {complete ? (
                <div role="status" className="flex flex-col gap-4 rounded-lg border bg-muted p-5">
                  <p className="font-semibold">Check your inbox</p>
                  <p className="text-sm leading-relaxed text-muted-foreground">If this address can receive confirmation emails, we’ve sent a link to finish setting up your account.</p>
                  <Button asChild variant="outline"><Link href="/login">Return to login</Link></Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <div className="flex flex-col gap-2"><Label htmlFor="display-name">Your name</Label><Input id="display-name" autoComplete="name" maxLength={100} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></div>
                  <div className="flex flex-col gap-2"><Label htmlFor="company-name">Company <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="company-name" autoComplete="organization" maxLength={160} value={companyName} onChange={(event) => setCompanyName(event.target.value)} /></div>
                  <div className="flex flex-col gap-2"><Label htmlFor="signup-email">Email address</Label><Input id="signup-email" type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} /></div>
                  <div className="flex flex-col gap-2"><Label htmlFor="signup-password">Password</Label><Input id="signup-password" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /><p className="text-xs text-muted-foreground">Use at least 8 characters.</p></div>
                  {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
                  <Button type="submit" disabled={pending} className="mt-1 w-full">{pending ? "Creating account…" : "Create client account"}{!pending && <ArrowRight aria-hidden="true" data-icon="inline-end" />}</Button>
                </form>
              )}
              <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="font-semibold text-primary underline-offset-4 hover:underline">Sign in</Link></p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  )
}
