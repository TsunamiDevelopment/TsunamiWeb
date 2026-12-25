import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient } from "@/lib/supabase/admin-account-management"

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function POST(request: Request, context: { params: Promise<{ inquiryId: string }> }) {
  const authorization = await authorizePermission("inquiries.invite")
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Sign in to continue." : "Administrator access is required." }, { status: authorization.status })
  const { inquiryId } = await context.params
  if (!uuidPattern.test(inquiryId)) return NextResponse.json({ error: "Invalid inquiry identifier." }, { status: 400 })
  try {
    const admin = createAdminServiceClient()
    const { data: inquiry, error: inquiryError } = await admin.from("inquiries").select("*").eq("id", inquiryId).maybeSingle()
    if (inquiryError || !inquiry) return NextResponse.json({ error: "Inquiry not found." }, { status: 404 })
    if (inquiry.status !== "accepted") return NextResponse.json({ error: "Accept the inquiry before sending an invitation." }, { status: 409 })
    if (inquiry.user_id || inquiry.invited_at) return NextResponse.json({ error: "This inquiry has already been invited." }, { status: 409 })

    const { data: existingProfile } = await admin.from("profiles").select("id").ilike("email", inquiry.email.toLowerCase()).maybeSingle()
    if (existingProfile) return NextResponse.json({ error: "An account already exists for this email address." }, { status: 409 })
    const { data: pendingInvitation } = await admin.from("account_invitations").select("id").eq("email", inquiry.email.toLowerCase()).eq("status", "pending").maybeSingle()
    if (pendingInvitation) return NextResponse.json({ error: "An invitation is already pending for this email address." }, { status: 409 })

    const origin = request.headers.get("origin") ?? new URL(request.url).origin
    const redirectUrl = new URL("/auth/callback", origin)
    redirectUrl.searchParams.set("next", "/account/setup")
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(inquiry.email.toLowerCase(), {
      redirectTo: redirectUrl.toString(),
      data: { display_name: inquiry.full_name, company_name: inquiry.business_name, invitation_message: inquiry.response_message, pending_inquiry_id: inquiry.id },
    })
    if (inviteError || !invited.user) return NextResponse.json({ error: inviteError?.message ?? "Unable to send the invitation." }, { status: 503 })
    const { error: recordError } = await admin.from("account_invitations").insert({ email: inquiry.email.toLowerCase(), user_id: invited.user.id, invited_by: authorization.user.id, display_name: inquiry.full_name, company_name: inquiry.business_name, invitation_message: inquiry.response_message, inquiry_id: inquiry.id })
    if (recordError) { await admin.auth.admin.deleteUser(invited.user.id); return NextResponse.json({ error: "The invitation could not be recorded." }, { status: 503 }) }
    await admin.from("inquiries").update({ user_id: invited.user.id, invited_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", inquiry.id)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ error: "Unable to send the invitation." }, { status: 503 })
  }
}
