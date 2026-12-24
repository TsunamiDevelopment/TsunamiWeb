"use client"

import { useEffect, useState } from "react"
import { KeyRound, Pencil, Trash2 } from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Passkey = {
  id: string
  friendly_name?: string
  created_at: string
  last_used_at?: string
}

function passkeyError(error: { code?: string; message?: string } | null) {
  if (!error) return ""
  if (error.code === "passkey_disabled") return "Passkeys are not enabled for this project yet. Ask an administrator to enable them in Supabase."
  if (error.code === "webauthn_credential_exists") return "This passkey is already registered to your account."
  if (error.code === "webauthn_credential_not_found") return "That passkey is no longer registered. Refresh and try again."
  if (error.code === "ERROR_CEREMONY_ABORTED" || error.message?.toLowerCase().includes("abort")) return "Passkey setup was cancelled. No changes were made."
  if (error.message?.toLowerCase().includes("not support") || error.message?.toLowerCase().includes("webAuthn".toLowerCase())) return "This browser or device does not support passkeys."
  return "We couldn’t complete the passkey request. Please try again."
}

function browserSupportsPasskeys() {
  return typeof window !== "undefined" && "PublicKeyCredential" in window && !!navigator.credentials
}

export function PasskeySettings() {
  const [passkeys, setPasskeys] = useState<Passkey[]>([])
  const [name, setName] = useState("")
  const [editingId, setEditingId] = useState("")
  const [editingName, setEditingName] = useState("")
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")
  const [supported, setSupported] = useState<boolean | null>(null)

  async function loadPasskeys() {
    if (!browserSupportsPasskeys()) { setLoading(false); return }
    const { data, error: listError } = await createClient().auth.passkey.list()
    if (listError) setError(passkeyError(listError))
    else setPasskeys(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    const available = browserSupportsPasskeys()
    setSupported(available)
    if (available) void loadPasskeys()
    else setLoading(false)
  }, [])

  async function register(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true); setError(""); setMessage("")
    if (!browserSupportsPasskeys()) { setError("This browser or device does not support passkeys."); setPending(false); return }
    const supabase = createClient()
    const { data, error: registerError } = await supabase.auth.registerPasskey()
    if (registerError || !data) { setError(passkeyError(registerError)); setPending(false); return }
    if (name.trim()) {
      const { error: updateError } = await supabase.auth.passkey.update({ passkeyId: data.id, friendlyName: name.trim().slice(0, 120) })
      if (updateError) { setError(passkeyError(updateError)); setPending(false); return }
    }
    setName(""); setMessage("Passkey added to your account."); await loadPasskeys(); setPending(false)
  }

  async function rename(passkeyId: string) {
    setPending(true); setError("")
    const { error: updateError } = await createClient().auth.passkey.update({ passkeyId, friendlyName: editingName.trim().slice(0, 120) || "Passkey" })
    if (updateError) setError(passkeyError(updateError))
    else { setEditingId(""); setEditingName(""); setMessage("Passkey name updated."); await loadPasskeys() }
    setPending(false)
  }

  async function remove(passkey: Passkey) {
    if (!window.confirm(`Remove ${passkey.friendly_name || "this passkey"} from your account?`)) return
    setPending(true); setError("")
    const { error: deleteError } = await createClient().auth.passkey.delete({ passkeyId: passkey.id })
    if (deleteError) setError(passkeyError(deleteError))
    else { setMessage("Passkey removed."); await loadPasskeys() }
    setPending(false)
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><KeyRound aria-hidden="true" className="size-5" /></span>
          <div><CardTitle>Passkeys</CardTitle><CardDescription className="mt-1">Use Face ID, Touch ID, Windows Hello, a device PIN, or a security key to sign in without a password.</CardDescription></div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {supported === false ? <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">Passkeys are not supported by this browser. Try a current version of Safari, Chrome, Edge, or another WebAuthn-compatible browser.</p> : supported === null ? <p className="text-sm text-muted-foreground">Checking passkey support…</p> : <>
          <form onSubmit={register} className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-4 sm:flex-row sm:items-end">
            <div className="flex-1"><Label htmlFor="passkey-name">New passkey name <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="passkey-name" className="mt-2" maxLength={120} placeholder="Personal MacBook" value={name} onChange={(event) => setName(event.target.value)} /></div>
            <Button type="submit" disabled={pending}>{pending ? "Waiting for device…" : "Add passkey"}</Button>
          </form>
          {loading ? <p className="text-sm text-muted-foreground">Loading passkeys…</p> : passkeys.length === 0 ? <p className="text-sm text-muted-foreground">No passkeys registered yet. You can skip this and add one later.</p> : <div className="flex flex-col gap-2">{passkeys.map((passkey) => <div key={passkey.id} className="rounded-lg border p-3"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-medium">{passkey.friendly_name || "Passkey"}</p><p className="mt-1 text-xs text-muted-foreground">Added {new Date(passkey.created_at).toLocaleDateString()} {passkey.last_used_at ? `· Last used ${new Date(passkey.last_used_at).toLocaleDateString()}` : ""}</p></div><Badge variant="secondary">Registered</Badge></div>{editingId === passkey.id ? <div className="mt-3 flex gap-2"><Input aria-label="Passkey name" maxLength={120} value={editingName} onChange={(event) => setEditingName(event.target.value)} /><Button size="sm" disabled={pending} onClick={() => void rename(passkey.id)}>Save</Button><Button size="sm" variant="outline" onClick={() => setEditingId("")}>Cancel</Button></div> : <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => { setEditingId(passkey.id); setEditingName(passkey.friendly_name || "") }}><Pencil aria-hidden="true" data-icon="inline-start" />Rename</Button><Button size="sm" variant="outline" className="text-destructive hover:text-destructive" disabled={pending} onClick={() => void remove(passkey)}><Trash2 aria-hidden="true" data-icon="inline-start" />Remove</Button></div>}</div>)}</div>}
        </>}
        {message && <p role="status" className="text-sm text-foreground">{message}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  )
}
