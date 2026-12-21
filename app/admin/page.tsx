import { redirect } from "next/navigation"
import { AdminDashboard } from "@/components/portal/admin-dashboard"
import { loadAdminAccountData } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"

export default async function AdminPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const [{ data: isAdmin, error: roleError }, { data: canOpenWorkspace, error: permissionError }] = await Promise.all([
    supabase.rpc("is_admin"),
    supabase.rpc("has_permission", { required_permission: "workspace.view" }),
  ])
  if (roleError || permissionError) throw new Error("Unable to verify workspace permissions")
  if (!isAdmin && !canOpenWorkspace) redirect("/portal")

  const [{ data: customers, error: customersError }, { data: projects, error: projectsError }, { data: invoices, error: invoicesError }, accountData] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,company_name,created_at").order("created_at", { ascending: false }),
    supabase.from("projects").select("id,user_id,name,description,status,due_date,created_at,updated_at,workflow_stage,approval_status,assigned_team").order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,user_id,project_id,invoice_number,description,amount_cents,status,due_date,created_at").order("created_at", { ascending: false }),
    loadAdminAccountData(),
  ])

  if (customersError || projectsError || invoicesError) throw new Error("Unable to load the admin workspace")
  const currentAccount = accountData.accounts.find((account) => account.id === user.id)
  const allowedPermissions = isAdmin ? ["*"] : accountData.roles.filter((role) => currentAccount?.roles.some((assigned) => assigned.id === role.id)).flatMap((role) => role.permissions)
  return <AdminDashboard adminEmail={user.email ?? "Administrator"} adminUserId={user.id} initialCustomers={customers ?? []} initialProjects={projects ?? []} initialInvoices={invoices ?? []} initialAccounts={accountData.accounts} initialAccountEvents={accountData.events} initialRoles={accountData.roles} isFullAdmin={Boolean(isAdmin)} allowedPermissions={allowedPermissions} />
}
