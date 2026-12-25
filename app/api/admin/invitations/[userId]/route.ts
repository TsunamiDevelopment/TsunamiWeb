import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const headers = { "Cache-Control": "no-store" }

export async function POST(request: Request, context: { params: Promise<{ userId: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "This request is not allowed." }, { status: 403, headers })
  const authorization = await authorizePermission("customers.invite")
  if (!authorization.ok) return NextResponse.json({ error: authorization.status === 401 ? "Sign in to continue." : "Administrator access is required." }, { status: authorization.status, headers })
  const { userId } = await context.params
  if (!uuidPattern.test(userId)) return NextResponse.json({ error: "Invalid account identifier." }, { status: 400, headers })

  let admin
  try { admin = createAdminServiceClient() } catch { return NextResponse.json({ error: "Account access is temporarily unavailable." }, { status: 503, headers }) }
  const [{ data: userData, error: userError }, { data: invitation, error: invitationError }] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin.from("account_invitations").select("*").eq("user_id", userId).in("status", ["pending", "expired"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ])
  if (userError || !userData.user || invitationError || !invitation || !userData.user.email) return NextResponse.json({ error: "A pending invitation was not found." }, { status: 404, headers })
  if (userData.user.email_confirmed_at && invitation.status !== "pending") return NextResponse.json({ error: "This invitation has already been accepted." }, { status: 409, headers })

  const { data: assignedRoles } = await admin.from("user_roles").select("role_id").eq("user_id", userId)
  const origin = request.headers.get("origin") ?? new URL(request.url).origin
  const redirectUrl = new URL("/auth/callback", origin)
  redirectUrl.searchParams.set("next", "/account/setup")
  await admin.from("account_invitations").delete().eq("id", invitation.id)
  const deleted = await admin.auth.admin.deleteUser(userId)
  if (deleted.error) return NextResponse.json({ error: "Unable to resend this invitation." }, { status: 503, headers })
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(userData.user.email, {
    redirectTo: redirectUrl.toString(),
    data: { display_name: invitation.display_name, company_name: invitation.company_name, invitation_message: invitation.invitation_message },
  })
  if (inviteError || !invited.user) return NextResponse.json({ error: "The previous invitation was removed, but a new invitation could not be sent." }, { status: 503, headers })
  await admin.from("profiles").update({ display_name: invitation.display_name, company_name: invitation.company_name, email: userData.user.email }).eq("id", invited.user.id)
  await admin.from("account_invitations").insert({ email: userData.user.email.toLowerCase(), user_id: invited.user.id, invited_by: authorization.user.id, display_name: invitation.display_name, company_name: invitation.company_name, invitation_message: invitation.invitation_message })
  for (const role of assignedRoles ?? []) await admin.from("user_roles").insert({ user_id: invited.user.id, role_id: role.role_id })
  return NextResponse.json({ ok: true }, { headers })
}
