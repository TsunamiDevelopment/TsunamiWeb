import { NextResponse } from "next/server"
import { authorizePermission, createAdminServiceClient, isSameOriginRequest } from "@/lib/supabase/admin-account-management"
import { permissionIds } from "@/lib/permissions"

const headers = { "Cache-Control": "no-store" }
const error = (message: string, status: number) => NextResponse.json({ error: message }, { status, headers })
type Context = { params: Promise<{ roleId: string }> }

export async function PATCH(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return error("This request is not allowed.", 403)
  const authorization = await authorizePermission("accounts.manage")
  if (!authorization.ok) return error("Administrator access is required.", authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503)
  const { roleId } = await context.params
  const body = await request.json().catch(() => null) as { name?: unknown; description?: unknown; permissions?: unknown } | null
  const name = typeof body?.name === "string" ? body.name.trim() : ""
  const description = typeof body?.description === "string" ? body.description.trim() : ""
  const permissions = Array.isArray(body?.permissions) ? body.permissions.filter((value): value is string => typeof value === "string") : []
  if (permissions.some((permission) => !permissionIds.has(permission))) return error("Choose only recognized permissions.", 400)
  if (!name || name.length > 80) return error("Enter a role name up to 80 characters.", 400)
  const admin = createAdminServiceClient()
  const { error: updateError } = await admin.from("roles").update({ name, description, updated_at: new Date().toISOString() }).eq("id", roleId)
  if (updateError) return error("Unable to update this role.", 409)
  const { error: deleteError } = await admin.from("role_permissions").delete().eq("role_id", roleId)
  if (deleteError) return error("Unable to update role permissions.", 503)
  if (permissions.length) await admin.from("role_permissions").insert(permissions.map((permission) => ({ role_id: roleId, permission })))
  return NextResponse.json({ ok: true }, { headers })
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return error("This request is not allowed.", 403)
  const authorization = await authorizePermission("accounts.manage")
  if (!authorization.ok) return error("Administrator access is required.", authorization.status === 401 ? 401 : authorization.status === 403 ? 403 : 503)
  const { roleId } = await context.params
  const admin = createAdminServiceClient()
  const { count } = await admin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role_id", roleId)
  if ((count ?? 0) > 0) return error("Remove this role from all accounts before deleting it.", 409)
  const { error: deleteError } = await admin.from("roles").delete().eq("id", roleId)
  if (deleteError) return error("Unable to delete this role.", 409)
  return NextResponse.json({ ok: true }, { headers })
}
