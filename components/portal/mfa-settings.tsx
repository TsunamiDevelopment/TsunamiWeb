"use client"

import { useEffect, useState } from "react"
import { ShieldCheck, Trash2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type TotpFactor = {
  id: string
  friendly_name?: string | null
  status: string
  created_at?: string
}

export function MfaSettings({ email }: { email: string }) {
  const [factors, setFactors] = useState<TotpFactor[]>([])
  const [name, setName] = useState("Tsunami authenticator")
  const [code, setCode] = useState("")
  const [enrollment, setEnrollment] = useState<{ id: string; qrCode: string; secret: string; uri: string } | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  async function loadFactors() {
    const { data, error: listError } = await createClient().auth.mfa.listFactors()
    if (listError) setError("We couldn’t load your authenticator settings.")
    else setFactors((data?.totp ?? []) as TotpFactor[])
    setLoading(false)
  }

  useEffect(() => { void loadFactors() }, [])

  async function beginEnrollment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true); setError(""); setMessage("")
    const { data, error: enrollError } = await createClient().auth.mfa.enroll({
      factorType: "totp",
      friendlyName: name.trim() || "Tsunami authenticator",
    })
    if (enrollError || !data?.totp) {
      setError(enrollError?.message || "We couldn’t start authenticator setup.")
    } else {
      setEnrollment({ id: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri })
      setCode("")
    }
    setPending(false)
  }

  async function verifyEnrollment(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!enrollment) return
    setPending(true); setError(""); setMessage("")
    const { error: verifyError } = await createClient().auth.mfa.challengeAndVerify({ factorId: enrollment.id, code: code.trim() })
    if (verifyError) setError("That authenticator code was not accepted. Check the code and try again.")
    else {
      setEnrollment(null); setCode(""); setMessage("Two-factor authentication is enabled."); await loadFactors()
    }
    setPending(false)
  }

  async function removeFactor(factor: TotpFactor) {
    if (!window.confirm(`Remove ${factor.friendly_name || "this authenticator"}?`)) return
    setPending(true); setError(""); setMessage("")
    const supabase = createClient()
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.currentLevel !== "aal2") {
      if (!currentPassword) {
        setError("Enter your current password to remove an authenticator."); setPending(false); return
      }
      const { error: reauthError } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
      if (reauthError) { setError("Your current password could not be verified."); setPending(false); return }
    }
    const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id })
    if (removeError) setError("We couldn’t remove that authenticator. Please sign in again and retry.")
    else { setCurrentPassword(""); setMessage("Two-factor authentication was removed."); await loadFactors() }
    setPending(false)
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ShieldCheck aria-hidden="true" className="size-5" /></span>
          <div><CardTitle>Two-factor authentication</CardTitle><CardDescription className="mt-1">Use a TOTP authenticator app as a separate security method from passkeys.</CardDescription></div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loading ? <p className="text-sm text-muted-foreground">Loading authenticator settings…</p> : factors.filter((factor) => factor.status === "verified").map((factor) => (
          <div key={factor.id} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="font-medium">{factor.friendly_name || "Authenticator app"}</p><p className="text-xs text-muted-foreground">Verified TOTP authenticator</p></div>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void removeFactor(factor)} className="text-destructive hover:text-destructive"><Trash2 aria-hidden="true" data-icon="inline-start" />Remove</Button>
          </div>
        ))}
        {enrollment ? (
          <form onSubmit={verifyEnrollment} className="rounded-lg border bg-muted/20 p-4">
            <p className="font-medium">Finish authenticator setup</p>
            <p className="mt-1 text-sm text-muted-foreground">Scan the QR code, or enter the secret manually, then verify the six-digit code before MFA is enabled.</p>
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start">
              <img src={enrollment.qrCode} alt="Authenticator QR code" className="size-40 rounded-md border bg-white p-2" />
              <div className="flex-1 space-y-3 text-sm"><div><span className="font-medium">Manual secret</span><code className="mt-1 block break-all rounded bg-background p-2 text-xs">{enrollment.secret}</code></div><div><Label htmlFor="mfa-code">Authenticator code</Label><Input id="mfa-code" className="mt-1" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} /></div><Button type="submit" disabled={pending}>{pending ? "Verifying…" : "Verify and enable"}</Button></div>
            </div>
          </form>
        ) : (
          <form onSubmit={beginEnrollment} className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 sm:flex-row sm:items-end">
            <div className="flex-1"><Label htmlFor="mfa-name">Authenticator name</Label><Input id="mfa-name" className="mt-2" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></div>
            <Button type="submit" disabled={pending}>{pending ? "Starting…" : "Set up authenticator"}</Button>
          </form>
        )}
        {factors.some((factor) => factor.status === "verified") && <div><Label htmlFor="mfa-current-password">Current password for removal <span className="font-normal text-muted-foreground">(only needed when the session is not recently verified)</span></Label><Input id="mfa-current-password" className="mt-2 max-w-sm" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div>}
        {message && <p role="status" className="text-sm">{message}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}
