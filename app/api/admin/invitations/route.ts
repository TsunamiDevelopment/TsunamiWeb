import { NextResponse } from "next/server"
import {
  authorizePermission,
  createAdminServiceClient,
  isSameOriginRequest,
} from "@/lib/supabase/admin-account-management"

const jsonHeaders = { "Cache-Control": "no-store" }
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function errorResponse(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: jsonHeaders })
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return errorResponse("This request is not allowed.", 403)
  const authorization = await authorizePermission("customers.invite")
  if (!authorization.ok) return errorResponse(authorization.status === 401 ? "Sign in to continue." : authorization.status === 403 ? "Administrator access is required." : "Account access is temporarily unavailable.", authorization.status)

  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : ""
  const displayName = typeof body?.displayName === "string" ? body.displayName.trim().slice(0, 100) : ""
  const companyName = typeof body?.companyName === "string" ? body.companyName.trim().slice(0, 160) : ""
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 2000) : ""
  const roleId = typeof body?.roleId === "string" ? body.roleId : null

  if (!emailPattern.test(email)) return errorResponse("Enter a valid customer email address.", 400)

  let admin
  try { admin = createAdminServiceClient() } catch { return errorResponse("Account access is temporarily unavailable.", 503) }

  const { data: existingUserData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  const existingUser = existingUserData?.users.find((user) => user.email?.toLowerCase() === email)
  if (existingUser) return errorResponse("An account already exists for this email address.", 409)

  const { data: existingInvitation, error: invitationLookupError } = await admin
    .from("account_invitations")
    .select("id")
    .eq("email", email)
    .eq("status", "pending")
    .maybeSingle()
  if (invitationLookupError) return errorResponse("Unable to check existing invitations.", 503)
  if (existingInvitation) return errorResponse("An invitation is already pending for this email address.", 409)

  if (roleId) {
    const { data: role } = await admin.from("roles").select("id").eq("id", roleId).maybeSingle()
    if (!role) return errorResponse("Choose a valid account role.", 400)
  }

  const origin = request.headers.get("origin") ?? new URL(request.url).origin
  const redirectUrl = new URL("/auth/callback", origin)
  redirectUrl.searchParams.set("next", "/account/setup")
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    // This redirect is used by Supabase's generated ConfirmationURL. The Invite
    // User template below intentionally bypasses that URL and sends token_hash
    // directly to this application's callback for server-side verifyOtp().
    redirectTo: redirectUrl.toString(),
    data: { display_name: displayName, company_name: companyName, invitation_message: message },
  })
  if (inviteError || !invited.user) return errorResponse(inviteError?.message ?? "Unable to send the invitation email.", 503)

  const { error: recordError } = await admin.from("account_invitations").insert({
    email, user_id: invited.user.id, invited_by: authorization.user.id, display_name: displayName,
    company_name: companyName, invitation_message: message,
  })
  if (recordError) {
    await admin.auth.admin.deleteUser(invited.user.id)
    return errorResponse("The invitation could not be recorded. No account was retained.", 503)
  }

  await admin.from("profiles").update({ display_name: displayName, company_name: companyName, email }).eq("id", invited.user.id)
  if (roleId) await admin.from("user_roles").insert({ user_id: invited.user.id, role_id: roleId })
  return NextResponse.json({ ok: true }, { headers: jsonHeaders })
}
