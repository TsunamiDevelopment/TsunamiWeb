import { redirect } from "next/navigation"
import { CustomerDashboard } from "@/components/portal/customer-dashboard"
import { createClient } from "@/lib/supabase/server"
import { createPendingProjectForUser } from "@/lib/supabase/onboarding-project"
import {
  getInvoiceTaxRatePercent,
} from "@/lib/stripe"

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string; invoice?: string }>
}) {
  const { payment, invoice: invoiceId } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/login")

  const { data: isAdmin } = await supabase.rpc("is_admin")
  if (isAdmin) redirect("/admin")

  try {
    await createPendingProjectForUser(user)
  } catch (error) {
    console.error("Unable to create the contact-form project:", error)
  }

  const [
    { data: profile, error: profileError },
    { data: projects, error: projectsError },
    { data: invoices, error: invoicesError },
    { data: payments, error: paymentsError },
  ] = await Promise.all([
    supabase.from("profiles").select("id,email,display_name,company_name").eq("id", user.id).single(),
    supabase.from("projects").select("id,name,description,status,due_date,updated_at,completed_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("invoices").select("id,project_id,invoice_number,description,amount_cents,status,due_date").eq("user_id", user.id).order("created_at", { ascending: false }),
    supabase.from("invoice_payments").select("id,invoice_id,amount_cents,subtotal_cents,tax_cents,paid_at,stripe_payment_intent_id").order("paid_at", { ascending: true }),
  ])

  if (profileError || projectsError || invoicesError || !profile) {
    redirect("/login?notice=account")
  }
  if (paymentsError) {
  console.error("Invoice payments query failed:", paymentsError)
  throw new Error(
    `Unable to load invoice payments: ${paymentsError.message}`
  )
}
  const invoicesWithPayments = (invoices ?? []).map((invoice) => {
    const invoicePayments = (payments ?? []).filter(
      (payment) => payment.invoice_id === invoice.id,
    )
    return {
      ...invoice,
      payments: invoicePayments,
      amount_paid_cents: invoicePayments.reduce(
        (total, payment) =>
          total + payment.subtotal_cents,
        0,
      ),
    }
  })
  const clientProjects = (projects ?? []).map((project) => ({
    ...project,
    status: project.workflow_stage === "approved" || project.workflow_stage === "team_assigned" || project.workflow_stage === "payment"
      ? project.workflow_stage
      : project.workflow_stage === "needs_details"
        ? "on_hold"
        : project.status,
  }))
  const paymentResult =
    payment === "success" || payment === "cancelled" ? payment : null
  return <CustomerDashboard profile={{ ...profile, email: profile.email ?? user.email ?? null }} projects={clientProjects} invoices={invoicesWithPayments} paymentResult={paymentResult} invoiceTaxRatePercent={getInvoiceTaxRatePercent()} initialInvoiceId={invoiceId ?? null} />
}
