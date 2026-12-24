"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, Waves } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type LoginFormProps = { notice?: string; reason?: string }
const emailOtpLifetimeSeconds = 15 * 60

function isSupabaseEmailRateLimit(error: { status?: number; code?: string; message?: string } | null) {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase()
  return error?.status === 429 || text.includes("rate limit") || text.includes("too many") || text.includes("security purposes") || text.includes("over_email_send_rate_limit")
}

function rateLimitWaitSeconds(error: { message?: string } | null) {
  const text = error?.message ?? ""
  const minuteMatch = text.match(/(?:after|in|wait)\s+(\d+)\s*minutes?/i)
  if (minuteMatch) return Number(minuteMatch[1]) * 60
  const secondMatch = text.match(/(?:after|in|wait)\s+(\d+)\s*seconds?/i)
  return secondMatch ? Number(secondMatch[1]) : null
}

function otpVerificationMessage(error: { code?: string; message?: string } | null) {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase()
  if (text.includes("expired") || text.includes("otp_expired")) return "This sign-in code has expired. Request a new code and try again."
  if (text.includes("already used") || text.includes("used") || text.includes("invalid_otp")) return "This sign-in code is invalid or has already been used. Request a new code and try again."
  return "That sign-in code was not accepted. Check the code and try again."
}

export function LoginForm({ notice, reason }: LoginFormProps) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [magicLinkMessage, setMagicLinkMessage] = useState("")
  const [pending, setPending] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [mfaPending, setMfaPending] = useState(false)
  const [mfaFactorId, setMfaFactorId] = useState("")
  const [mfaCode, setMfaCode] = useState("")
  const [step, setStep] = useState<"email" | "methods" | "code">("email")
  const [code, setCode] = useState("")
  const [codeExpiresAt, setCodeExpiresAt] = useState<number | null>(null)
  const [codeTimeLeft, setCodeTimeLeft] = useState(0)
  const [resendWait, setResendWait] = useState(0)
  const [codeEmail, setCodeEmail] = useState("")
  const codeRequestInFlight = useRef(false)
  const router = useRouter()

  function passkeyMessage(error: { code?: string; message?: string } | null) {
    if (error?.code === "passkey_disabled") return "Passkey sign-in is not enabled yet. Please use email and password or ask an administrator to enable it."
    if (error?.code === "ERROR_CEREMONY_ABORTED" || error?.message?.toLowerCase().includes("abort")) return "Passkey sign-in was cancelled."
    if (error?.message?.toLowerCase().includes("not support")) return "This browser or device does not support passkeys."
    if (error?.code === "email_not_confirmed") return "Please confirm your email before signing in with a passkey."
    return "We couldn’t sign you in with that passkey. Please try again or use your password."
  }

  async function finishSignIn() {
    const supabase = createClient()
    const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (assuranceError) {
      await supabase.auth.signOut(); setError("We couldn’t verify your account security. Please try again."); return false
    }
    if (assurance.nextLevel === "aal2" && assurance.currentLevel !== "aal2") {
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors()
      const factor = factors?.totp?.find((item) => item.status === "verified")
      if (factorsError || !factor) {
        await supabase.auth.signOut(); setError("Your account requires two-factor authentication, but no verified authenticator is available."); return false
      }
      const { error: challengeError } = await supabase.auth.mfa.challenge({ factorId: factor.id })
      if (challengeError) {
        await supabase.auth.signOut(); setError("We couldn’t start the two-factor authentication challenge. Please try again."); return false
      }
      setMfaFactorId(factor.id); setMfaPending(true); return false
    }
    const response = await fetch("/api/auth/resolve", { cache: "no-store" })
    const result = await response.json().catch(() => null) as { redirectTo?: string; error?: string } | null
    if (!response.ok || !result?.redirectTo) {
      await supabase.auth.signOut()
      setError(result?.error ?? "We couldn’t verify account access. Please try again shortly.")
      return false
    }
    router.replace(result.redirectTo)
    router.refresh()
    return true
  }

  async function signInWithPasskey() {
    setPending(true)
    setError("")
    if (typeof window === "undefined" || !("PublicKeyCredential" in window) || !navigator.credentials) {
      setError("This browser or device does not support passkeys.")
      setPending(false)
      return
    }
    const { error: passkeyError } = await createClient().auth.signInWithPasskey()
    if (passkeyError) {
      setError(passkeyMessage(passkeyError))
      setPending(false)
      return
    }
    await finishSignIn()
    setPending(false)
  }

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

    await finishSignIn()
    setPending(false)
  }

  useEffect(() => {
    if (step !== "code" || !codeExpiresAt) return
    const update = () => setCodeTimeLeft(Math.max(0, Math.ceil((codeExpiresAt - Date.now()) / 1000)))
    update()
    const interval = window.setInterval(update, 1000)
    return () => window.clearInterval(interval)
  }, [codeExpiresAt, step])

  useEffect(() => {
    if (resendWait <= 0) return
    const interval = window.setInterval(() => setResendWait((current) => Math.max(0, current - 1)), 1000)
    return () => window.clearInterval(interval)
  }, [resendWait])

  function continueWithEmail(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    setMagicLinkMessage("")
    if (!email.trim()) {
      setError("Enter your email address to continue.")
      return
    }
    setEmail(email.trim())
    setStep("methods")
  }

  async function sendSignInCode() {
    const normalizedEmail = email.trim()
    setError("")
    setMagicLinkMessage("")
    if (!normalizedEmail) {
      setError("Enter your email address to receive a sign-in code.")
      return
    }
    if (resendWait > 0 || codeRequestInFlight.current) return
    codeRequestInFlight.current = true
    setPending(true)
    // Never leave a previous request's code available while a new request is being sent.
    setCode("")
    setCodeEmail("")
    setCodeExpiresAt(null)
    setCodeTimeLeft(0)
    const callbackUrl = new URL("/auth/callback", window.location.origin)
    callbackUrl.searchParams.set("next", "/portal")
    const { error: magicLinkError } = await createClient().auth.signInWithOtp({
      email: normalizedEmail,
      options: {
        shouldCreateUser: false,
        emailRedirectTo: callbackUrl.toString(),
      },
    })
    if (magicLinkError) {
      if (isSupabaseEmailRateLimit(magicLinkError)) {
        const waitSeconds = rateLimitWaitSeconds(magicLinkError)
        if (waitSeconds) setResendWait(waitSeconds)
        setError(waitSeconds
          ? `Supabase is limiting sign-in emails. Please try again in ${waitSeconds} seconds.`
          : "Supabase is temporarily limiting sign-in emails. Please try again shortly.")
      } else {
        setError("We couldn’t deliver a sign-in code to that address. Check the email and try again.")
      }
    } else {
      setResendWait(0)
      setCodeEmail(normalizedEmail)
      setCodeExpiresAt(Date.now() + emailOtpLifetimeSeconds * 1000)
      setStep("code")
      setMagicLinkMessage("We sent an eight-digit code to your email.")
    }
    codeRequestInFlight.current = false
    setPending(false)
  }

  async function verifyMfa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setError("")
    const { error: verifyError } = await createClient().auth.mfa.challengeAndVerify({ factorId: mfaFactorId, code: mfaCode.trim() })
    if (verifyError) { setError("That authenticator code was not accepted."); setPending(false); return }
    setMfaPending(false); setMfaCode(""); await finishSignIn(); setPending(false)
  }

  async function verifySignInCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true); setError("")
    const requestedEmail = codeEmail
    if (!requestedEmail) {
      setError("Request a new sign-in code before entering it.")
      setPending(false)
      return
    }
    const { error: verifyError } = await createClient().auth.verifyOtp({ email: requestedEmail, token: code.trim(), type: "email" })
    if (verifyError) {
      setError(otpVerificationMessage(verifyError))
      setPending(false)
      return
    }
    await finishSignIn()
    setPending(false)
  }

  function backToEmail() {
    setStep("email")
    setCode("")
    setCodeEmail("")
    setCodeExpiresAt(null)
    setCodeTimeLeft(0)
    setResendWait(0)
    setError("")
    setMagicLinkMessage("")
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(37,99,235,0.09),transparent_34%),#f8fafc] px-4 py-6 text-foreground sm:px-6 lg:px-10 lg:py-8">
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-7xl flex-col">
        <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-semibold text-foreground transition hover:text-primary">
          <ArrowLeft aria-hidden="true" className="size-4" /> Tsunami Development
        </Link>
        <div className="grid flex-1 items-center gap-10 py-8 sm:py-12 md:grid-cols-[minmax(0,1.08fr)_minmax(440px,500px)] md:gap-12 lg:gap-20 lg:py-14">
          <section className="relative mx-auto w-full max-w-2xl overflow-hidden rounded-3xl border border-primary/10 bg-gradient-to-br from-primary/[0.08] via-background/80 to-background px-7 py-10 shadow-sm sm:px-10 sm:py-14 lg:px-14 lg:py-16">
            <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full border-[34px] border-primary/[0.06]" />
            <div className="pointer-events-none absolute -bottom-28 -left-20 size-72 rounded-full border-[26px] border-primary/[0.05]" />
            <div className="pointer-events-none absolute right-10 top-1/2 h-32 w-56 -translate-y-1/2 rounded-[45%] border border-primary/[0.08]" />
            <div className="relative">
            <div className="mb-9 inline-flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
              <Waves aria-hidden="true" className="size-6" />
            </div>
            <p className="mb-4 text-xs font-bold uppercase tracking-[0.22em] text-primary">Client services</p>
            <h1 className="max-w-xl text-balance text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">Your work, in one place.</h1>
            <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Sign in to follow project progress, review invoices, and stay connected with your Tsunami team.
            </p>
            <div className="mt-12 flex flex-col gap-4 border-t border-primary/10 pt-7 text-sm text-muted-foreground sm:flex-row sm:items-center sm:gap-8">
              <span className="inline-flex items-center gap-2"><LockKeyhole aria-hidden="true" className="size-4 text-primary" /> Private by account</span>
              <span>Projects and billing, together</span>
            </div>
            </div>
          </section>

          <Card className="mx-auto w-full max-w-lg rounded-2xl border-border/80 bg-background/95 shadow-2xl shadow-primary/10 backdrop-blur-sm">
            <CardHeader className="gap-5 px-7 pb-6 pt-8 sm:px-9 sm:pt-9">
              <div>
                <CardTitle className="text-3xl tracking-tight">Welcome back</CardTitle>
                <CardDescription className="mt-3 text-base">Sign in securely to continue to Tsunami Development.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="px-7 pb-8 sm:px-9">
              {notice === "confirmation" && <p role="status" className="mb-4 rounded-md border bg-muted px-3 py-2 text-sm text-muted-foreground">{reason === "expired" ? "This confirmation or invitation link has expired. Ask for a new email and try again." : reason === "missing" ? "The confirmation link was missing required authentication information. Request a new email and try again." : reason === "exchange_failed" ? "Supabase could not establish your session from this link. Request a new email and try again." : "This confirmation or invitation link is invalid or has already been used. Request a new email and try again."}</p>}
              {notice === "confirmed" && <p role="status" className="mb-4 rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">Your email has been confirmed. You can now sign in.</p>}
              {mfaPending ? <form onSubmit={verifyMfa} className="flex flex-col gap-4"><div><Label htmlFor="login-mfa-code">Authenticator code</Label><Input id="login-mfa-code" className="mt-2 h-11" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} placeholder="000000" /></div><p className="text-sm text-muted-foreground">Enter the current code from your authenticator app to finish signing in.</p><Button type="submit" disabled={pending} className="h-11">{pending ? "Verifying…" : "Verify and continue"}</Button><Button type="button" variant="ghost" disabled={pending} onClick={() => { void createClient().auth.signOut(); setMfaPending(false); setMfaCode("") }}>Cancel</Button></form> : step === "email" ? <form onSubmit={continueWithEmail} className="flex flex-col gap-5"><div className="flex flex-col gap-2"><Label htmlFor="login-email">Email address</Label><Input id="login-email" className="h-11" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button type="submit" className="h-11 w-full">Continue<ArrowRight aria-hidden="true" data-icon="inline-end" /></Button><button type="button" disabled={pending} onClick={() => void signInWithPasskey()} className="mx-auto -mt-2 inline-flex items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline"><KeyRound aria-hidden="true" className="size-3.5" />Sign in with a passkey</button></form> : step === "methods" ? <div className="flex flex-col gap-5"><div className="flex items-center justify-between"><div><p className="text-sm font-medium">Sign in as</p><p className="mt-1 max-w-[260px] truncate text-sm text-muted-foreground">{email}</p></div><Button type="button" variant="ghost" size="sm" onClick={backToEmail}>Change</Button></div><div className="grid gap-3"><Button type="button" variant="default" disabled={pending || resendWait > 0} onClick={() => void sendSignInCode()} className="h-11 w-full">{resendWait > 0 ? `Try again in ${resendWait}s` : "Email me a sign-in code"}</Button><Button type="button" variant="outline" disabled={pending} onClick={() => setStep("password")} className="h-11 w-full">Enter password</Button></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<button type="button" disabled={pending} onClick={() => void signInWithPasskey()} className="mt-1 text-sm text-muted-foreground underline-offset-4 transition hover:text-foreground hover:underline"><KeyRound aria-hidden="true" className="mr-1 inline size-3.5" />Use a passkey instead</button></div> : step === "code" ? <form onSubmit={verifySignInCode} className="flex flex-col gap-4"><div className="flex items-center justify-between"><div><p className="text-sm font-medium">Check your email</p><p className="mt-1 max-w-[240px] truncate text-sm text-muted-foreground">{codeEmail || email}</p></div><Button type="button" variant="ghost" size="sm" onClick={backToEmail}>Change</Button></div><div className="flex flex-col gap-2"><Label htmlFor="login-code">Sign-in code</Label><Input id="login-code" className="h-11" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="00000000" /></div><p className="text-xs text-muted-foreground">Code expires in {Math.floor(codeTimeLeft / 60)}:{String(codeTimeLeft % 60).padStart(2, "0")}</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{magicLinkMessage && <p role="status" className="rounded-md border border-primary/20 bg-primary/5 px-3 py-2 text-sm">{magicLinkMessage}</p>}<Button type="submit" disabled={pending || code.length !== 8} className="h-11 w-full">{pending ? "Verifying…" : "Verify and sign in"}</Button><Button type="button" variant="ghost" disabled={pending || resendWait > 0} onClick={() => void sendSignInCode()}>{resendWait > 0 ? `Resend available in ${resendWait}s` : "Resend code"}</Button></form> : <form onSubmit={handleSubmit} className="flex flex-col gap-5"><div className="flex items-center justify-between"><p className="text-sm font-medium">Enter your password</p><Button type="button" variant="ghost" size="sm" onClick={() => { setStep("methods"); setError("") }}>Back</Button></div><div className="flex flex-col gap-2"><Label htmlFor="login-password">Password</Label><div className="relative"><Input id="login-password" className="h-11 pr-12" type={showPassword ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((current) => !current)} className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground">{showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}</button></div></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button type="submit" disabled={pending} className="h-11 w-full">{pending ? "Signing in…" : "Sign in"}<ArrowRight aria-hidden="true" data-icon="inline-end" /></Button></form>}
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
