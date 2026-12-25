export const permissionCatalog = [
  { id: "workspace.view", label: "Open operations workspace", category: "Workspace", description: "Open the Tsunami Operations workspace and its permitted sections." },
  { id: "projects.view", label: "View projects", category: "Projects", description: "View project records, customer project details, and project activity." },
  { id: "projects.create", label: "Create projects", category: "Projects", description: "Create a project for an existing customer." },
  { id: "projects.edit", label: "Edit projects", category: "Projects", description: "Edit project details and customer-facing project communication." },
  { id: "projects.delete", label: "Delete projects", category: "Projects", description: "Delete projects and their associated invoice records when selected." },
  { id: "projects.assign", label: "Assign project teams", category: "Projects", description: "Assign a project to a team role and manage its delivery owner." },
  { id: "projects.workflow", label: "Manage project workflow", category: "Projects", description: "Advance workflow stages, set target dates, and record workflow updates." },
  { id: "projects.reviews", label: "Manage project reviews", category: "Projects", description: "Review customer submissions and manage review responses and files." },
  { id: "inquiries.view", label: "View inquiries", category: "Inquiries", description: "View public customer inquiries and their spam-review metadata." },
  { id: "inquiries.update", label: "Update inquiries", category: "Inquiries", description: "Update inquiry status and private internal notes." },
  { id: "inquiries.respond", label: "Respond to inquiries", category: "Inquiries", description: "Save customer response drafts and send inquiry email responses." },
  { id: "inquiries.invite", label: "Invite inquiry customers", category: "Inquiries", description: "Invite an accepted inquiry customer into the portal." },
  { id: "customers.view", label: "View customers", category: "Customers", description: "View customer profiles and account status." },
  { id: "customers.edit", label: "Edit customers", category: "Customers", description: "Edit customer profile and company details." },
  { id: "customers.invite", label: "Invite customers", category: "Customers", description: "Create and send customer account invitations." },
  { id: "customers.manage", label: "Manage customer access", category: "Customers", description: "Disable, delete, and manage customer role access." },
  { id: "invoices.view", label: "View invoices", category: "Invoices", description: "View invoice records and payment status." },
  { id: "invoices.create", label: "Create invoices", category: "Invoices", description: "Create invoices for customers and projects." },
  { id: "invoices.edit", label: "Edit invoices", category: "Invoices", description: "Edit invoice details, status, and project assignment." },
  { id: "invoices.delete", label: "Delete invoices", category: "Invoices", description: "Delete invoices when the workflow permits it." },
  { id: "payments.view", label: "View payments", category: "Payments", description: "View payment sessions and recorded payment transactions." },
  { id: "payments.manage", label: "Manage payments", category: "Payments", description: "Create and manage payment links for invoices." },
  { id: "accounts.view", label: "View accounts", category: "Accounts", description: "View the account directory and account activity." },
  { id: "accounts.manage", label: "Manage accounts and roles", category: "Accounts", description: "Manage account access, invitations, roles, and permission assignments." },
] as const

export type PermissionId = typeof permissionCatalog[number]["id"]
export const permissionIds = new Set<string>(permissionCatalog.map((permission) => permission.id))

