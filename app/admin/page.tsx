import { redirect } from "next/navigation"
import { AdminDashboard } from "@/components/portal/admin-dashboard"
import { createAdminServiceClient, loadAdminAccountData } from "@/lib/supabase/admin-account-management"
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
    supabase.from("projects").select("id,user_id,name,description,status,due_date,created_at,updated_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason").order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,user_id,project_id,invoice_number,description,amount_cents,status,due_date,created_at,updated_at").order("created_at", { ascending: false }),
    loadAdminAccountData(),
  ])

  const { data: inquiries, error: inquiriesError } = isAdmin
    ? await createAdminServiceClient().from("inquiries").select("*").order("created_at", { ascending: false })
    : { data: [], error: null }

  if (customersError || projectsError || invoicesError || inquiriesError) throw new Error("Unable to load the admin workspace")
  const invoiceRows = invoices ?? []
  let invoicePayments: {
    id: string
    invoice_id: string
    amount_cents: number
    paid_at: string
    stripe_payment_intent_id: string
  }[] = []

  if (invoiceRows.length > 0) {
    const { data: payments, error: paymentsError } = await supabase
      .from("invoice_payments")
      .select("id,invoice_id,amount_cents,subtotal_cents,tax_cents,paid_at,stripe_payment_intent_id")
      .in("invoice_id", invoiceRows.map((invoice) => invoice.id))
      .order("paid_at", { ascending: true })
    if (paymentsError) throw new Error("Unable to load invoice payments")
    invoicePayments = payments ?? []
  }

  const invoicesWithPayments = invoiceRows.map((invoice) => {
    const payments = invoicePayments.filter(
      (payment) => payment.invoice_id === invoice.id,
    )
    return {
      ...invoice,
      payments,
      amount_paid_cents: payments.reduce(
        (total, payment) =>
          total + payment.subtotal_cents,
        0,
      ),
    }
  })

  const currentAccount = accountData.accounts.find((account) => account.id === user.id)
  const allowedPermissions = isAdmin ? ["*"] : accountData.roles.filter((role) => currentAccount?.roles.some((assigned) => assigned.id === role.id)).flatMap((role) => role.permissions)
  return <AdminDashboard adminEmail={user.email ?? "Administrator"} adminUserId={user.id} initialCustomers={customers ?? []} initialProjects={projects ?? []} initialInvoices={invoicesWithPayments} initialInquiries={inquiries ?? []} initialAccounts={accountData.accounts} initialAccountEvents={accountData.events} initialRoles={accountData.roles} isFullAdmin={Boolean(isAdmin)} allowedPermissions={allowedPermissions} />
}
