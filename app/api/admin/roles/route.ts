import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"
import { permissionIds } from "@/lib/permissions"

const headers = { "Cache-Control": "no-store" }
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers })

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return error("This request is not allowed.", 403)
  const authorization = await authorizePermission("accounts.manage")
  if (!authorization.ok) return error("Administrator access is required.", authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503)
  const body = await request.json().catch(() => null) as { name?: unknown; description?: unknown; permissions?: unknown } | null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const description = typeof body?.description === "string" ? body.description.trim() : ""
  const permissions = Array.isArray(body?.permissions) ? body.permissions.filter((value): value is string => typeof value === "string") : []
  if (permissions.some((permission) => !permissionIds.has(permission))) return error("Choose only recognized permissions.", 400)
  if (!name || name.length > 80) return error("Enter a role name up to 80 characters.", 400)
  const admin = createAdminServiceClient()
  const { data: role, error: roleError } = await admin.from("roles").insert({ name, description }).select("id,name,description").single()
  if (roleError || !role) return error(roleError?.code === "23505" ? "A role with that name already exists." : "Unable to create this role.", 409)
  if (permissions.length) await admin.from("role_permissions").insert(permissions.map((permission) => ({ role_id: role.id, permission })))
  return NextResponse.json({ role: { ...role, permissions, memberCount: 0 } }, { headers })
}

export async function GET() {
  const authorization = await authorizePermission("accounts.manage")
  if (!authorization.ok) return error("Administrator access is required.", authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503)
  const admin = createAdminServiceClient()
  const { data, error: queryError } = await admin.from("roles").select("id,name,description,role_permissions(permission)").order("name")
  if (queryError) return error("Unable to load roles.", 503)
  return NextResponse.json({ roles: data ?? [] }, { headers })
}
