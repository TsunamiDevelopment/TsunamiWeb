import { NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) return NextResponse.json({ error: "Your invitation session is no longer valid." }, { status: 401 })
  const admin = createAdminServiceClient()
  const { data: invitation, error } = await admin.from("account_invitations").select("id,status,user_id,expires_at,inquiry_id").eq("user_id", user.id).eq("email", user.email.toLowerCase()).eq("status", "pending").maybeSingle()
  if (error || !invitation) return NextResponse.json({ error: "This invitation is no longer available." }, { status: 409 })
  if (Date.parse(invitation.expires_at) <= Date.now()) {
    await admin.from("account_invitations").update({ status: "expired" }).eq("id", invitation.id)
    return NextResponse.json({ error: "This invitation has expired. Ask the administrator to resend it." }, { status: 410 })
  }
  const { error: updateError } = await admin.from("account_invitations").update({ status: "active", accepted_at: new Date().toISOString() }).eq("id", invitation.id).eq("status", "pending")
  if (updateError) return NextResponse.json({ error: "Unable to complete account setup." }, { status: 503 })
  return NextResponse.json({ ok: true, hasInquiry: Boolean(invitation.inquiry_id) })
}
