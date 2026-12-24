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

type AccountAction =
  | "approve_email"
  | "resend_email"
  | "disable"
  | "enable"
  | "assign_role"
  | "remove_role"

function responseError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: jsonHeaders })
}

async function getTarget(
  admin: ReturnType<typeof createAdminServiceClient>,
  userId: string,
) {
  const [
    { data: userData, error: userError },
    { data: profile, error: profileError },
    { data: adminMembership, error: adminError },
    { data: invitation, error: invitationError },
  ] = await Promise.all([
    admin.auth.admin.getUserById(userId),
    admin.from("profiles").select("id,disabled_at").eq("id", userId).maybeSingle(),
    admin.from("admin_users").select("user_id").eq("user_id", userId).maybeSingle(),
    admin.from("account_invitations").select("status,expires_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ])

  if (userError || !userData.user) {
    return { error: responseError("Account not found.", 404) } as const
  }

  if (profileError || adminError || invitationError) {
    return { error: responseError("Unable to load account status.", 503) } as const
  }

  const authBanActive = userData.user.banned_until
    ? Date.parse(userData.user.banned_until) > Date.now()
    : false

  return {
    user: userData.user,
    profile,
    isAdmin: Boolean(adminMembership),
    isDisabled: !profile || Boolean(profile.disabled_at) || authBanActive,
    invitationStatus: invitation?.status === "pending" && Date.parse(invitation.expires_at) <= Date.now() ? "expired" : invitation?.status ?? "none",
  } as const
}

export async function PATCH(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return responseError("This request is not allowed.", 403)
  }

  const authorization = await authorizeAdmin()

  if (!authorization.ok) {
    return responseError(
      authorization.status === 401
        ? "Sign in to continue."
        : authorization.status === 403
          ? "Administrator access is required."
          : "Account access is temporarily unavailable.",
      authorization.status,
    )
  }

  const { userId } = await context.params

  if (!uuidPattern.test(userId)) {
    return responseError("Invalid account identifier.", 400)
  }

  const body = await request.json().catch(() => null) as {
    action?: unknown
    roleId?: unknown
  } | null

  const actions: AccountAction[] = [
    "approve_email",
    "resend_email",
    "disable",
    "enable",
    "assign_role",
    "remove_role",
  ]

  if (
    !body ||
    typeof body.action !== "string" ||
    !actions.includes(body.action as AccountAction)
  ) {
    return responseError("Choose a valid account action.", 400)
  }

  if (userId === authorization.user.id) {
    return responseError(
      "You cannot change your own administrator account.",
      409,
    )
  }

  let admin

  try {
    admin = createAdminServiceClient()
  } catch {
    return responseError("Account access is temporarily unavailable.", 503)
  }

  const target = await getTarget(admin, userId)

  if ("error" in target) return target.error

  if (!target.profile) {
    return responseError(
      "This account has no profile and cannot be managed safely.",
      409,
    )
  }

  const action = body.action as AccountAction

  if (
    (action === "assign_role" || action === "remove_role") &&
    (typeof body.roleId !== "string" || !uuidPattern.test(body.roleId))
  ) {
    return responseError("Choose a valid role.", 400)
  }

  if (action === "disable" && target.isAdmin) {
    return responseError(
      "Remove full administrator access before disabling this account.",
      409,
    )
  }

  if (action === "approve_email" && target.user.email_confirmed_at) {
    return responseError("This email address is already confirmed.", 409)
  }

  if ((action === "approve_email" || action === "resend_email") && target.invitationStatus === "pending") {
    return responseError("Use the invitation actions for this pending account.", 409)
  }

  if (action === "resend_email") {
    if (target.user.email_confirmed_at) {
      return responseError("This email address is already confirmed.", 409)
    }

    if (!target.user.email) {
      return responseError("This account has no email address to verify.", 409)
    }

    const origin = request.headers.get("origin") ?? new URL(request.url).origin
    const { error: resendError } = await authorization.session.auth.resend({
      type: "signup",
      email: target.user.email,
      options: {
        emailRedirectTo: `${origin}/auth/callback`,
      },
    })

    if (resendError) {
      return responseError(
        resendError.status === 429
          ? "Too many verification emails were requested. Please wait before trying again."
          : "Unable to resend the verification email.",
        resendError.status === 429 ? 429 : 503,
      )
    }

    return NextResponse.json({ ok: true }, { headers: jsonHeaders })
  }

  if (action === "enable" && !target.isDisabled) {
    return responseError("This account is already enabled.", 409)
  }

  // Staff role assignment and removal are separate from full administrator access.
  if (action === "assign_role" || action === "remove_role") {
    const roleId = body.roleId as string

    const { data: role, error: roleError } = await admin
      .from("roles")
      .select("id,name")
      .eq("id", roleId)
      .maybeSingle()

    if (roleError || !role) {
      return responseError("Role not found.", 404)
    }

    if (action === "assign_role") {
      const { data: existing, error: existingError } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("user_id", userId)
        .eq("role_id", roleId)
        .maybeSingle()

      if (existingError) {
        return responseError("Unable to check the current role assignment.", 503)
      }

      if (existing) {
        return responseError("This role is already assigned to the account.", 409)
      }
    } else {
      const { data: existing, error: existingError } = await admin
        .from("user_roles")
        .select("user_id")
        .eq("user_id", userId)
        .eq("role_id", roleId)
        .maybeSingle()

      if (existingError) {
        return responseError("Unable to check the current role assignment.", 503)
      }

      if (!existing) {
        return responseError("This role is not assigned to the account.", 409)
      }
    }

    const eventType = action === "assign_role" ? "role_assigned" : "role_removed"

    let eventId: string

    try {
      eventId = await startAdminAccountEvent(
        admin,
        authorization.user.id,
        userId,
        eventType,
        {
          targetEmail: target.user.email ?? null,
          roleId,
          roleName: role.name,
        },
      )
    } catch {
      return responseError(
        "The role change was not started because its audit record could not be created.",
        503,
      )
    }

    const result = action === "assign_role"
      ? await admin.from("user_roles").insert({
          user_id: userId,
          role_id: roleId,
        })
      : await admin.from("user_roles")
          .delete()
          .eq("user_id", userId)
          .eq("role_id", roleId)

    try {
      await finishAdminAccountEvent(
        admin,
        eventId,
        result.error ? "failed" : "succeeded",
      )
    } catch {
      return responseError(
        result.error
          ? "The role change failed and its audit record could not be finalized."
          : "The role change completed, but its audit record could not be finalized. Refresh the account list.",
        503,
      )
    }

    if (result.error) {
      return responseError("Unable to update this account's roles.", 409)
    }

    return NextResponse.json({ ok: true }, { headers: jsonHeaders })
  }

  const eventType =
    action === "approve_email"
      ? "email_manually_approved"
      : action === "disable"
        ? "account_disabled"
        : "account_enabled"

  let eventId: string

  try {
    eventId = await startAdminAccountEvent(
      admin,
      authorization.user.id,
      userId,
      eventType,
      { targetEmail: target.user.email ?? null },
    )
  } catch {
    return responseError(
      "The action was not started because its audit record could not be created.",
      503,
    )
  }

  let actionError = false

  if (action === "approve_email") {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      email_confirm: true,
    })

    actionError = Boolean(error)
  } else if (action === "disable") {
    const { error: profileError, data: updatedProfile } = await admin
      .from("profiles")
      .update({ disabled_at: new Date().toISOString() })
      .eq("id", userId)
      .select("id")
      .maybeSingle()

    if (profileError || !updatedProfile) {
      actionError = true
    } else {
      const { error: banError } = await admin.auth.admin.updateUserById(
        userId,
        { ban_duration: "876000h" },
      )

      if (banError) {
        await admin
          .from("profiles")
          .update({ disabled_at: null })
          .eq("id", userId)

        actionError = true
      }
    }
  } else {
    const { error: unbanError } = await admin.auth.admin.updateUserById(
      userId,
      { ban_duration: "none" },
    )

    if (unbanError) {
      actionError = true
    } else {
      const { error: profileError, data: updatedProfile } = await admin
        .from("profiles")
        .update({ disabled_at: null })
        .eq("id", userId)
        .select("id")
        .maybeSingle()

      if (profileError || !updatedProfile) {
        await admin.auth.admin.updateUserById(
          userId,
          { ban_duration: "876000h" },
        )

        actionError = true
      }
    }
  }

  try {
    await finishAdminAccountEvent(
      admin,
      eventId,
      actionError ? "failed" : "succeeded",
    )
  } catch {
    return responseError(
      actionError
        ? "The action failed and its audit record could not be finalized."
        : "The action completed, but its audit record could not be finalized. Refresh the account list.",
      503,
    )
  }

  if (actionError) {
    return responseError(
      "Unable to complete this account action. No partial change was retained.",
      503,
    )
  }

  return NextResponse.json({ ok: true }, { headers: jsonHeaders })
}

export async function DELETE(request: Request, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return responseError("This request is not allowed.", 403)
  }

  const authorization = await authorizeAdmin()

  if (!authorization.ok) {
    return responseError(
      authorization.status === 401
        ? "Sign in to continue."
        : authorization.status === 403
          ? "Administrator access is required."
          : "Account access is temporarily unavailable.",
      authorization.status,
    )
  }

  const { userId } = await context.params

  if (!uuidPattern.test(userId)) {
    return responseError("Invalid account identifier.", 400)
  }

  if (userId === authorization.user.id) {
    return responseError(
      "You cannot delete your own administrator account.",
      409,
    )
  }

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
    eventId = await startAdminAccountEvent(
      admin,
      authorization.user.id,
      userId,
      "account_deleted",
      { targetEmail: target.user.email ?? null },
    )
  } catch {
    return responseError(
      "The account was not deleted because its audit record could not be created.",
      503,
    )
  }

  const body = await request.json().catch(() => null) as {
    deleteProjects?: unknown
    deleteInvoices?: unknown
  } | null
  const deleteProjects = body?.deleteProjects !== false
  const deleteInvoices = body?.deleteInvoices !== false

  if (
    (body?.deleteProjects !== undefined && typeof body.deleteProjects !== "boolean") ||
    (body?.deleteInvoices !== undefined && typeof body.deleteInvoices !== "boolean")
  ) {
    await finishAdminAccountEvent(admin, eventId, "failed").catch(() => undefined)
    return responseError("Choose valid project and invoice deletion options.", 400)
  }

  const { error: relatedDataError } = await admin.rpc("prepare_account_deletion", {
    p_user_id: userId,
    p_delete_projects: deleteProjects,
    p_delete_invoices: deleteInvoices,
  })

  if (relatedDataError) {
    await finishAdminAccountEvent(admin, eventId, "failed").catch(() => undefined)
    return responseError("Unable to apply the selected project and invoice deletion options.", 503)
  }

  const { error } = await admin.auth.admin.deleteUser(userId)

  try {
    await finishAdminAccountEvent(
      admin,
      eventId,
      error ? "failed" : "succeeded",
    )
  } catch {
    return responseError(
      error
        ? "Account deletion failed and its audit record could not be finalized."
        : "The account was deleted, but its audit record could not be finalized. Refresh the account list.",
      503,
    )
  }

  if (error) {
    return responseError("Unable to delete this account.", 503)
  }

  return NextResponse.json({ ok: true }, { headers: jsonHeaders })
}
