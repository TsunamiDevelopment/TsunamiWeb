export const rolePermissions = [
  { id: "workspace.view", label: "Open operations workspace", group: "Workspace" },
  { id: "projects.view", label: "View projects", group: "Projects" },
  { id: "projects.create", label: "Create projects", group: "Projects" },
  { id: "projects.edit", label: "Edit project status and details", group: "Projects" },
  { id: "projects.delete", label: "Delete projects", group: "Projects" },
  { id: "invoices.view", label: "View invoices", group: "Billing" },
  { id: "invoices.create", label: "Create invoices", group: "Billing" },
  { id: "invoices.edit", label: "Edit invoice details, status, and project assignment", group: "Billing" },
  { id: "invoices.delete", label: "Delete invoices", group: "Billing" },
  { id: "customers.view", label: "View customer profiles", group: "Customers" },
  { id: "customers.edit", label: "Edit customer profiles", group: "Customers" },
] as const

export type RolePermission = typeof rolePermissions[number]["id"]
export type AdminRole = { id: string; name: string; description: string; permissions: string[]; memberCount: number }
