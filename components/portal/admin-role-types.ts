import { permissionCatalog, type PermissionId } from "@/lib/permissions"

export const rolePermissions = permissionCatalog.map((permission) => ({
  ...permission,
  group: permission.category,
}))

export type RolePermission = PermissionId
export type AdminRole = { id: string; name: string; description: string; permissions: string[]; memberCount: number }
