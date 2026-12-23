import { timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import type { User } from "@supabase/supabase-js"
import {
  createAdminServiceClient,
  finishAdminAccountEvent,
  isAccountInactiveForCleanup,
  loadCustomRoleAssignments,
  startAdminAccountEvent,
} from "@/lib/supabase/admin-account-management"

export const dynamic = "force-dynamic"

const accountPageSize = 1000
const maxAccountPages = 20

function isAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET
  const authorization = request.headers.get("authorization")

  if (!secret || !authorization?.startsWith("Bearer ")) return false

  const providedSecret = Buffer.from(authorization.slice(7))
  const expectedSecret = Buffer.from(secret)

  return (
    providedSecret.length === expectedSecret.length &&
    timingSafeEqual(providedSecret, expectedSecret)
  )
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 })
  }

  let admin: ReturnType<typeof createAdminServiceClient>

  try {
    admin = createAdminServiceClient()
  } catch {
    return NextResponse.json(
      { error: "Account cleanup is not configured." },
      { status: 503 },
    )
  }

  try {
    const users: User[] = []
    let reachedEnd = false

    for (let page = 1; page <= maxAccountPages; page += 1) {
      const { data, error } = await admin.auth.admin.listUsers({
        page,
        perPage: accountPageSize,
      })

      if (error) throw new Error("Unable to load accounts for cleanup.")

      users.push(...data.users)

      if (data.users.length < accountPageSize) {
        reachedEnd = true
        break
      }
    }

    if (!reachedEnd) {
      throw new Error("Account directory exceeds the supported page limit.")
    }

    const [{ data: administrators, error: administratorsError }, customRoleAssignments] =
      await Promise.all([
      admin.from("admin_users").select("user_id"),
      loadCustomRoleAssignments(
        admin,
        users.map((user) => user.id),
      ),
    ])

    if (administratorsError) {
      throw new Error("Unable to verify administrator accounts.")
    }

    const administratorIds = new Set(
      (administrators ?? []).map(({ user_id }) => user_id),
    )
    const customRoleUserIds = new Set(
      customRoleAssignments.map(({ user_id }) => user_id),
    )
    const now = Date.now()
    let deleted = 0
    let skipped = 0

    for (const user of users) {
      if (administratorIds.has(user.id) || customRoleUserIds.has(user.id)) {
        skipped += 1
        continue
      }

      const lastActivityAt = user.last_sign_in_at ?? user.created_at

      if (!isAccountInactiveForCleanup(user.last_sign_in_at ?? null, user.created_at, now)) {
        skipped += 1
        continue
      }

      const { data: project, error: projectError } = await admin
        .from("projects")
        .select("id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle()

      if (projectError) {
        throw new Error("Unable to verify whether an account has projects.")
      }

      if (project) {
        skipped += 1
        continue
      }

      const eventId = await startAdminAccountEvent(
        admin,
        null,
        user.id,
        "account_deleted",
        {
          reason: "inactive_30_days_no_projects",
          lastActivityAt,
        },
      )

      const { error: deleteError } = await admin.auth.admin.deleteUser(user.id)

      await finishAdminAccountEvent(
        admin,
        eventId,
        deleteError ? "failed" : "succeeded",
      )

      if (deleteError) {
        throw new Error("Unable to delete an inactive account.")
      }

      deleted += 1
    }

    return NextResponse.json({ deleted, skipped })
  } catch (error) {
    console.error("Inactive account cleanup failed:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Account cleanup failed." },
      { status: 503 },
    )
  }
}
