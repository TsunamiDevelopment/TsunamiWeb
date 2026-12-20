import { redirect } from "next/navigation"
import { AdminDashboard } from "@/components/portal/admin-dashboard"
import { loadAdminAccountData } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"

export default async function AdminPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin")
  if (roleError) throw new Error("Unable to verify administrator permissions")
  if (!isAdmin) redirect("/portal")

  const [{ data: customers, error: customersError }, { data: projects, error: projectsError }, { data: invoices, error: invoicesError }, accountData] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,company_name,created_at").order("created_at", { ascending: false }),
    supabase.from("projects").select("id,user_id,name,description,status,due_date,created_at").order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,user_id,invoice_number,description,amount_cents,status,due_date,created_at").order("created_at", { ascending: false }),
    loadAdminAccountData(),
  ])

  if (customersError || projectsError || invoicesError) throw new Error("Unable to load the admin workspace")
  return <AdminDashboard adminEmail={user.email ?? "Administrator"} adminUserId={user.id} initialCustomers={customers ?? []} initialProjects={projects ?? []} initialInvoices={invoices ?? []} initialAccounts={accountData.accounts} initialAccountEvents={accountData.events} />
}
