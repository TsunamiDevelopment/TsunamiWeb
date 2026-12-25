import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient } from "@/lib/supabase/admin-account-management"

const pageSize = 20
const eventTypes = new Set([
  "role_assigned",
  "role_removed",
  "email_manually_approved",
  "account_disabled",
  "account_enabled",
  "account_deleted",
])
const statuses = new Set(["started", "succeeded", "failed"])

function responseBody(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } })
}

function safeSearch(value: string) {
  return value.trim().slice(0, 120).replace(/[,%()]/g, "")
}

export async function GET(request: Request) {
  const authorization = await authorizePermission("accounts.view")
  if (!authorization.ok) {
    return responseBody({ error: authorization.status === 401 ? "Sign in to continue." : "Administrator access is required." }, authorization.status)
  }

  const url = new URL(request.url)
  const requestedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10)
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const eventType = url.searchParams.get("eventType") ?? "all"
  const status = url.searchParams.get("status") ?? "all"
  const search = safeSearch(url.searchParams.get("search") ?? "")

  if (eventType !== "all" && !eventTypes.has(eventType)) return responseBody({ error: "Invalid activity type." }, 400)
  if (status !== "all" && !statuses.has(status)) return responseBody({ error: "Invalid activity status." }, 400)

  let admin
  try { admin = createAdminServiceClient() } catch { return responseBody({ error: "Account activity is temporarily unavailable." }, 503) }

  let matchingProfileIds: string[] = []
  if (search) {
    const { data: matchingProfiles, error: profileError } = await admin
      .from("profiles")
      .select("id")
      .ilike("email", `%${search}%`)
      .limit(1000)
    if (profileError) return responseBody({ error: "Unable to search account activity." }, 503)
    matchingProfileIds = (matchingProfiles ?? []).map((profile) => profile.id)
  }

  let query = admin
    .from("admin_account_events")
    .select("id,actor_user_id,target_user_id,event_type,status,created_at,completed_at,details", { count: "exact" })
    .order("created_at", { ascending: false })

  if (eventType !== "all") query = query.eq("event_type", eventType)
  if (status !== "all") query = query.eq("status", status)
  if (search) {
    const searchPattern = `%${search}%`
    const searchClauses = [`details->>targetEmail.ilike.${searchPattern}`]
    if (matchingProfileIds.length > 0) {
      const ids = matchingProfileIds.join(",")
      searchClauses.unshift(`target_user_id.in.(${ids})`, `actor_user_id.in.(${ids})`)
    }
    query = query.or(searchClauses.join(","))
  }

  const from = (page - 1) * pageSize
  const { data: events, count, error } = await query.range(from, from + pageSize - 1)
  if (error) return responseBody({ error: "Unable to load account activity." }, 503)

  const rows = events ?? []
  const relatedIds = Array.from(new Set(rows.flatMap((event) => [event.actor_user_id, event.target_user_id]).filter(Boolean))) as string[]
  const { data: relatedProfiles, error: relatedProfilesError } = relatedIds.length
    ? await admin.from("profiles").select("id,email").in("id", relatedIds)
    : { data: [], error: null }
  if (relatedProfilesError) return responseBody({ error: "Unable to load account activity details." }, 503)

  const emails = new Map((relatedProfiles ?? []).map((profile) => [profile.id, profile.email]))
  const enrichedEvents = rows.map((event) => ({
    ...event,
    actor_email: event.actor_user_id ? emails.get(event.actor_user_id) ?? null : null,
    target_email: event.target_user_id ? emails.get(event.target_user_id) ?? null : null,
  }))
  const total = count ?? 0

  return responseBody({
    events: enrichedEvents,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  })
}
