import { NextResponse } from "next/server"
import {
  authorizeAdmin,
  createAdminServiceClient,
  finishAdminAccountEvent,
  isSameOriginRequest,
  startAdminAccountEvent,
} from "@/lib/supabase/admin-account-management"

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const jsonHeaders = { "Cache-Control": "no-store" }
type RouteContext = { params: Promise<{ userId: string }> }
type AccountAction = "make_admin" | "make_customer" | "approve_email" | "disable" | "enable"

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: jsonHeaders })
}

async function getTarget(admin: ReturnType<typeof createAdminServiceClient>, userId: string) {
  const [{ data: userData, error: userError }, { data: profile, error: profileError }, { data: role, error: roleError }] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin.from("profiles").select("id,disabled_at").eq("id", userId).maybeSingle(),
    admin.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
  ])

  if (userError || !userData.user) return { error: responseError("Account not found.", 404) } as const
  if (profileError || roleError) return { error: responseError("Unable to load account status.", 503) } as const

  const authBanActive = userData.user.banned_until ? Date.parse(userData.user.banned_until) > Date.now() : false
  return {
    user: userData.user,
    profile,
    isAdmin: Boolean(role),
    isDisabled: !profile || Boolean(profile.disabled_at) || authBanActive,
  } as const
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) return responseError("This request is not allowed.", 403)

  const authorization = await authorizeAdmin()
  if (!authorization.ok) return responseError(authorization.status === 401 ? "Sign in to continue." : authorization.status === 403 ? "Administrator access is required." : "Account access is temporarily unavailable.", authorization.status)

  const { userId } = await context.params
  if (!uuidPattern.test(userId)) return responseError("Invalid account identifier.", 400)

  const body = await request.json().catch(() => null) as { action?: unknown } | null
  const actions: AccountAction[] = ["make_admin", "make_customer", "approve_email", "disable", "enable"]
  if (!body || typeof body.action !== "string" || !actions.includes(body.action as AccountAction)) {
    return responseError("Choose a valid account action.", 400)
  }

  if (userId === authorization.user.id) return responseError("You cannot change your own administrator account.", 409)

  let admin
  try {
    admin = createAdminServiceClient()
  } catch {
    return responseError("Account access is temporarily unavailable.", 503)
  }

  const target = await getTarget(admin, userId)
  if ("error" in target) return target.error
  if (!target.profile) return responseError("This account has no profile and cannot be managed safely.", 409)

  const action = body.action as AccountAction
  if (action === "make_admin" || action === "make_customer") {
    if (target.isDisabled) return responseError("Enable this account before changing its role.", 409)
  }
  if (action === "disable" && target.isAdmin) return responseError("Remove the administrator role before disabling this account.", 409)
  if (action === "approve_email" && target.user.email_confirmed_at) return responseError("This email address is already confirmed.", 409)
  if (action === "enable" && !target.isDisabled) return responseError("This account is already enabled.", 409)

  const eventType = action === "make_admin" ? "role_assigned"
    : action === "make_customer" ? "role_removed"
      : action === "approve_email" ? "email_manually_approved"
        : action === "disable" ? "account_disabled" : "account_enabled"

  let eventId: string
  try {
    eventId = await startAdminAccountEvent(admin, authorization.user.id, userId, eventType, { targetEmail: target.user.email ?? null })
  } catch {
    return responseError("The action was not started because its audit record could not be created.", 503)
  }

  let actionError = false
  if (action === "make_admin" || action === "make_customer") {
    const { error } = await authorization.session.rpc("set_admin_membership", {
      p_target_user_id: userId,
      p_make_admin: action === "make_admin",
    })
    if (error) {
      actionError = true
      await finishAdminAccountEvent(admin, eventId, "failed").catch(() => undefined)
      const message = error.message.toLowerCase()
      if (message.includes("final administrator") || message.includes("cannot change their own role")) return responseError("That administrator role change is not allowed.", 409)
      if (message.includes("administrator access required")) return responseError("Administrator access is required.", 403)
      return responseError("Unable to change this account role.", 409)
    }
  } else if (action === "approve_email") {
    const { error } = await admin.auth.admin.updateUserById(userId, { email_confirm: true })
    actionError = Boolean(error)
  } else if (action === "disable") {
    const { error: profileError, data: updatedProfile } = await admin.from("profiles").update({ disabled_at: new Date().toISOString() }).eq("id", userId).select("id").maybeSingle()
    if (profileError || !updatedProfile) {
      actionError = true
    } else {
      const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" })
      if (banError) {
        await admin.from("profiles").update({ disabled_at: null }).eq("id", userId)
        actionError = true
      }
    }
  } else {
    const { error: unbanError } = await admin.auth.admin.updateUserById(userId, { ban_duration: "none" })
    if (unbanError) {
      actionError = true
    } else {
      const { error: profileError, data: updatedProfile } = await admin.from("profiles").update({ disabled_at: null }).eq("id", userId).select("id").maybeSingle()
      if (profileError || !updatedProfile) {
        await admin.auth.admin.updateUserById(userId, { ban_duration: "876000h" })
        actionError = true
      }
    }
  }

  try {
    await finishAdminAccountEvent(admin, eventId, actionError ? "failed" : "succeeded")
  } catch {
    return responseError(actionError ? "The action failed and its audit record could not be finalized." : "The action completed, but its audit record could not be finalized. Refresh the account list.", 503)
  }

  if (actionError) return responseError("Unable to complete this account action. No partial change was retained.", 503)
  return NextResponse.json({ ok: true }, { headers: jsonHeaders })
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) return responseError("This request is not allowed.", 403)

  const authorization = await authorizeAdmin()
  if (!authorization.ok) return responseError(authorization.status === 401 ? "Sign in to continue." : authorization.status === 403 ? "Administrator access is required." : "Account access is temporarily unavailable.", authorization.status)

  const { userId } = await context.params
  if (!uuidPattern.test(userId)) return responseError("Invalid account identifier.", 400)
  if (userId === authorization.user.id) return responseError("You cannot delete your own administrator account.", 409)

  let admin
  try {
    admin = createAdminServiceClient()
  } catch {
    return responseError("Account access is temporarily unavailable.", 503)
  }

  const target = await getTarget(admin, userId)
  if ("error" in target) return target.error

  let eventId: string
  try {
    eventId = await startAdminAccountEvent(admin, authorization.user.id, userId, "account_deleted", { targetEmail: target.user.email ?? null })
  } catch {
    return responseError("The account was not deleted because its audit record could not be created.", 503)
  }

  const { error } = await admin.auth.admin.deleteUser(userId)
  try {
    await finishAdminAccountEvent(admin, eventId, error ? "failed" : "succeeded")
  } catch {
    return responseError(error ? "Account deletion failed and its audit record could not be finalized." : "The account was deleted, but its audit record could not be finalized. Refresh the account list.", 503)
  }

  if (error) return responseError("Unable to delete this account.", 503)
  return NextResponse.json({ ok: true }, { headers: jsonHeaders })
}
