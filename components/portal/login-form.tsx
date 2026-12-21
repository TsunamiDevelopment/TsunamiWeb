"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Waves } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type LoginFormProps = { notice?: string }

export function LoginForm({ notice }: LoginFormProps) {
  const [mode, setMode] = useState<"customer" | "admin">("customer")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const router = useRouter()

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError("")
    const supabase = createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password })

    if (signInError) {
      if (signInError.code === "email_not_confirmed") {
        setError("Please confirm your email from the link we sent before signing in.")
      } else if (signInError.status === 429 || signInError.code?.includes("rate_limit")) {
        setError("Too many sign-in attempts. Please wait a moment and try again.")
      } else if (signInError.code === "invalid_credentials") {
        setError("We couldn’t sign you in with those details. Check your email and password, then try again.")
      } else {
        setError("We couldn’t complete sign-in right now. Please try again shortly.")
      }
      setPending(false)
      return
    }

    const [{ data: isAdmin, error: roleError }, { data: canOpenWorkspace, error: permissionError }] = await Promise.all([
      supabase.rpc("is_admin"),
      supabase.rpc("has_permission", { required_permission: "workspace.view" }),
    ])
    if (roleError || permissionError) {
      await supabase.auth.signOut()
      setError("We couldn’t verify account access. Please try again shortly.")
      setPending(false)
      return
    }

    if (mode === "admin" && !isAdmin && !canOpenWorkspace) {
      await supabase.auth.signOut()
      setError("This account doesn’t have administrator access.")
      setPending(false)
      return
    }

    router.replace(isAdmin || (mode === "admin" && canOpenWorkspace) ? "/admin" : "/portal")
    router.refresh()
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-6xl flex-col">
        <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-foreground transition hover:text-primary">
          <ArrowLeft aria-hidden="true" className="size-4" /> Tsunami Development
        </Link>
        <div className="grid flex-1 items-center gap-12 py-12 md:grid-cols-[minmax(0,1fr)_minmax(360px,410px)] md:gap-8 lg:gap-12">
          <section className="mx-auto w-full max-w-xl">
            <div className="mb-8 inline-flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Waves aria-hidden="true" className="size-6" />
            </div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-primary">Client services</p>
            <h1 className="max-w-lg text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Your work, in one place.</h1>
            <p className="mt-5 max-w-lg text-pretty leading-relaxed text-muted-foreground">
              Sign in to follow project progress, review invoices, and stay connected with your Tsunami team.
            </p>
            <div className="mt-10 flex flex-col gap-4 border-t pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:gap-8">
              <span className="inline-flex items-center gap-2"><LockKeyhole aria-hidden="true" className="size-4 text-primary" /> Private by account</span>
              <span>Projects and billing, together</span>
            </div>
          </section>

          <Card className="mx-auto w-full max-w-md border-border/80 shadow-xl shadow-primary/5">
            <CardHeader className="gap-4 pb-5">
              <div>
                <CardTitle className="text-2xl">Welcome back</CardTitle>
                <CardDescription className="mt-2">Use your email and password to continue.</CardDescription>
              </div>
              <div className="grid grid-cols-2 rounded-lg bg-muted p-1" aria-label="Choose account type">
                {(["customer", "admin"] as const).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => { setMode(item); setError("") }}
                    aria-pressed={mode === item}
                    className={cn("rounded-md px-3 py-2.5 text-sm font-medium capitalize transition", mode === item ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                  >
                    {item === "customer" ? "Client login" : "Admin login"}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent>
              {notice === "confirmation" && <p role="status" className="mb-4 rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">The confirmation link could not be completed. Please sign in or request a new link.</p>}
              <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="login-email">Email address</Label>
                  <Input id="login-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" />
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="login-password">Password</Label>
                  </div>
                  <div className="relative">
                    <Input id="login-password" className="pr-12" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((current) => !current)} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground">
                      {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
                    </button>
                  </div>
                </div>
                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={pending} className="w-full">
                  {pending ? "Signing in…" : `Continue to ${mode === "admin" ? "admin" : "client"} portal`}
                  {!pending && <ArrowRight aria-hidden="true" data-icon="inline-end" />}
                </Button>
              </form>
              <p className="mt-6 text-center text-sm text-muted-foreground">
                New to Tsunami? <Link href="/signup" className="font-semibold text-primary underline-offset-4 hover:underline">Create a client account</Link>
              </p>
            </CardContent>
          </Card>
        </div>
        <p className="border-t py-5 text-xs text-muted-foreground">© {new Date().getFullYear()} Tsunami Development</p>
      </div>
    </main>
  )
}
