import "server-only"

import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js"
import type { AdminAccount, AdminAccountData, AdminAccountEvent } from "@/components/portal/admin-account-types"
import type { AdminRole } from "@/components/portal/admin-role-types"
import { createClient as createSessionClient } from "@/lib/supabase/server"

const inactivityPeriodMs = 30 * 24 * 60 * 60 * 1000
const millisecondsPerDay = 24 * 60 * 60 * 1000

export type AdminAuthorization =
  | { ok: true; user: User; session: Awaited<ReturnType<typeof createSessionClient>> }
  | { ok: false; status: 401 | 403 | 503 }

export async function authorizeAdmin(): Promise<AdminAuthorization> {
  const session = await createSessionClient()

  const {
    data: { user },
    error: userError,
  } = await session.auth.getUser()

  if (userError || !user) return { ok: false, status: 401 }

  const { data: isAdmin, error: roleError } = await session.rpc("is_admin")

  if (roleError) return { ok: false, status: 503 }
  if (!isAdmin) return { ok: false, status: 403 }

  return { ok: true, user, session }
}

export function createAdminServiceClient() {
  const supabaseUrl =
    process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Supabase admin configuration is unavailable")
  }

  return createSupabaseClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  })
}

export function isAccountInactiveForCleanup(
  lastSignInAt: string | null,
  createdAt: string,
  now = Date.now(),
) {
  return getAccountDeletionDaysRemaining(lastSignInAt, createdAt, now) === 0
}

export function getAccountDeletionDaysRemaining(
  lastSignInAt: string | null,
  createdAt: string,
  now = Date.now(),
) {
  const lastActivityTime = Date.parse(lastSignInAt ?? createdAt)

  if (!Number.isFinite(lastActivityTime)) return null

  return Math.max(
    0,
    Math.ceil((lastActivityTime + inactivityPeriodMs - now) / millisecondsPerDay),
  )
}

export async function loadCustomRoleAssignments(
  supabase: ReturnType<typeof createAdminServiceClient>,
  userIds: string[],
) {
  const assignments: { user_id: string; role_id: string }[] = []
  const userBatchSize = 500
  const pageSize = 1000

  for (let batchStart = 0; batchStart < userIds.length; batchStart += userBatchSize) {
    const userIdBatch = userIds.slice(batchStart, batchStart + userBatchSize)

    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("user_roles")
        .select("user_id,role_id")
        .in("user_id", userIdBatch)
        .order("user_id")
        .order("role_id")
        .range(offset, offset + pageSize - 1)

      if (error) {
        throw new Error("Unable to verify custom role assignments")
      }

      assignments.push(...(data ?? []))

      if ((data ?? []).length < pageSize) break
    }
  }

  return assignments
}

export async function loadAdminAccountData(): Promise<AdminAccountData> {
  const supabase = createAdminServiceClient()

  const users: User[] = []
  let reachedEnd = false

  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 1000,
    })

    if (error) {
      throw new Error("Unable to load account directory")
    }

    users.push(...data.users)

    if (data.users.length < 1000) {
      reachedEnd = true
      break
    }
  }

  if (!reachedEnd) {
    throw new Error("Account directory exceeds the supported page limit")
  }

  const userIds = users.map((user) => user.id)

  const [
    profilesResult,
    adminUsersResult,
    eventsResult,
    customRolesResult,
    userRoleAssignments,
  ] = await Promise.all([
    userIds.length
      ? supabase
          .from("profiles")
          .select("id,display_name,company_name,disabled_at")
          .in("id", userIds)
      : Promise.resolve({ data: [], error: null }),

    supabase.from("admin_users").select("user_id"),

    supabase
      .from("admin_account_events")
      .select(
        "id,actor_user_id,target_user_id,event_type,status,created_at,completed_at,details"
      )
      .order("created_at", { ascending: false })
      .limit(30),

    supabase
      .from("roles")
      .select("id,name,description,role_permissions(permission)")
      .order("name"),

    loadCustomRoleAssignments(supabase, userIds),
  ])

  if (
    profilesResult.error ||
    adminUsersResult.error ||
    eventsResult.error ||
    customRolesResult.error
  ) {
    throw new Error("Unable to load administrator account data")
  }

  const profilesById = new Map(
    (profilesResult.data ?? []).map((profile) => [profile.id, profile])
  )

  const adminIds = new Set(
    (adminUsersResult.data ?? []).map((admin) => admin.user_id)
  )
  const customRoleUserIds = new Set(
    userRoleAssignments.map((assignment) => assignment.user_id)
  )

  const now = Date.now()
  const accountIdsWithoutAdmin = users
    .filter((user) => !adminIds.has(user.id))
    .map((user) => user.id)
  const projectOwnerIds = new Set<string>()
  const projectQueryBatchSize = 500
  const projectPageSize = 1000

  for (
    let batchStart = 0;
    batchStart < accountIdsWithoutAdmin.length;
    batchStart += projectQueryBatchSize
  ) {
    const userIdBatch = accountIdsWithoutAdmin.slice(
      batchStart,
      batchStart + projectQueryBatchSize,
    )

    for (let offset = 0; ; offset += projectPageSize) {
      const { data: projects, error: projectsError } = await supabase
        .from("projects")
        .select("id,user_id")
        .in("user_id", userIdBatch)
        .order("id")
        .range(offset, offset + projectPageSize - 1)

      if (projectsError) {
        throw new Error("Unable to verify project ownership for account cleanup")
      }

      for (const project of projects ?? []) {
        projectOwnerIds.add(project.user_id)
      }

      if ((projects ?? []).length < projectPageSize) break
    }
  }

  const customRoles = (customRolesResult.data ?? []).map((role) => ({
    id: role.id as string,
    name: role.name as string,
    description: role.description as string,
    permissions: (
      (role.role_permissions ?? []) as { permission: string }[]
    ).map((permission) => permission.permission),
    memberCount: 0,
  })) as AdminRole[]

  const customRolesById = new Map(
    customRoles.map((role) => [role.id, role])
  )

  const userRolesByUser = new Map<
    string,
    { id: string; name: string }[]
  >()

  for (const assignment of userRoleAssignments) {
    const role = customRolesById.get(assignment.role_id)
    if (!role) continue

    const current = userRolesByUser.get(assignment.user_id) ?? []

    current.push({ id: role.id, name: role.name })
    userRolesByUser.set(assignment.user_id, current)

    role.memberCount += 1
  }

  const accounts: AdminAccount[] = users
    .map((user) => {
      const profile = profilesById.get(user.id)

      const authBanActive = user.banned_until
        ? Date.parse(user.banned_until) > Date.now()
        : false

      return {
        id: user.id,
        email: user.email ?? null,
        displayName: profile?.display_name ?? "",
        companyName: profile?.company_name ?? "",
        createdAt: user.created_at,
        lastSignInAt: user.last_sign_in_at ?? null,
        emailConfirmedAt: user.email_confirmed_at ?? null,
        hasProfile: Boolean(profile),
        isAdmin: adminIds.has(user.id),
        isDisabled: !profile || Boolean(profile.disabled_at) || authBanActive,
        deletionDaysRemaining:
          !adminIds.has(user.id) &&
          !customRoleUserIds.has(user.id) &&
          !projectOwnerIds.has(user.id)
            ? getAccountDeletionDaysRemaining(
                user.last_sign_in_at ?? null,
                user.created_at,
                now,
              )
            : null,
        roles: userRolesByUser.get(user.id) ?? [],
      }
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))

  return {
    accounts,
    events: (eventsResult.data ?? []) as AdminAccountEvent[],
    roles: customRoles,
  }
}

export async function startAdminAccountEvent(
  supabase: ReturnType<typeof createAdminServiceClient>,
  actorUserId: string | null,
  targetUserId: string,
  eventType: AdminAccountEvent["event_type"],
  details: Record<string, string | null> = {}
) {
  const { data, error } = await supabase
    .from("admin_account_events")
    .insert({
      actor_user_id: actorUserId,
      target_user_id: targetUserId,
      event_type: eventType,
      details,
    })
    .select("id")
    .single()

  if (error || !data) {
    throw new Error("Unable to record the administrator action")
  }

  return data.id as string
}

export async function finishAdminAccountEvent(
  supabase: ReturnType<typeof createAdminServiceClient>,
  eventId: string,
  status: "succeeded" | "failed"
) {
  const { error } = await supabase
    .from("admin_account_events")
    .update({
      status,
      completed_at: new Date().toISOString(),
    })
    .eq("id", eventId)

  if (error) {
    throw new Error("Unable to finalize the administrator action log")
  }
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin")

  if (!origin) return false

  let originUrl: URL

  try {
    originUrl = new URL(origin)
  } catch {
    return false
  }

  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    .trim()

  const host = (
    forwardedHost ?? request.headers.get("host")
  )?.toLowerCase()

  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim()
    .toLowerCase()

  const expectedProtocol = forwardedProtocol
    ? `${forwardedProtocol}:`
    : new URL(request.url).protocol

  if (
    host &&
    originUrl.host.toLowerCase() === host &&
    originUrl.protocol === expectedProtocol
  ) {
    return true
  }

  // Browsers set this from the initiator context, covering trusted
  // reverse proxies whose internal Host differs from the public origin.
  return request.headers.get("sec-fetch-site") === "same-origin"
}