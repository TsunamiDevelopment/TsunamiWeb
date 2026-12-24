import { notFound, redirect } from "next/navigation"
import {
  CustomerInvoicePaymentPage,
  type PortalInvoice,
  type PortalProject,
  type PortalProfile,
} from "@/components/portal/customer-dashboard"
import { createClient } from "@/lib/supabase/server"
import {
  getInvoiceTaxRatePercent,
} from "@/lib/stripe"

export default async function PortalInvoicePage({
  params,
}: {
  params: Promise<{ invoiceId: string }>
}) {
  const { invoiceId } = await params
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect("/login")

  const { data: isAdmin } = await supabase.rpc("is_admin")
  if (isAdmin) redirect("/admin")

  const [profileResult, invoiceResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id,email,display_name,company_name")
      .eq("id", user.id)
      .single(),
    supabase
      .from("invoices")
      .select("id,project_id,invoice_number,description,amount_cents,status,due_date")
      .eq("id", invoiceId)
      .eq("user_id", user.id)
      .maybeSingle(),
  ])

  if (profileResult.error || !profileResult.data) {
    redirect("/login?notice=account")
  }
  if (invoiceResult.error) {
    throw new Error("Unable to load the invoice")
  }
  if (!invoiceResult.data) notFound()

  const invoice = invoiceResult.data
  const [{ data: payments, error: paymentsError }, { data: project, error: projectError }] =
    await Promise.all([
      supabase
        .from("invoice_payments")
        .select("id,invoice_id,amount_cents,subtotal_cents,tax_cents,paid_at,stripe_payment_intent_id")
        .eq("invoice_id", invoice.id)
        .order("paid_at", { ascending: true }),
      invoice.project_id
        ? supabase
            .from("projects")
            .select(
              "id,name,description,status,due_date,updated_at,workflow_stage,approval_status,assigned_team,review_attachment_path,review_attachment_name,customer_review_status,customer_review_reason",
            )
            .eq("id", invoice.project_id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ])

  if (paymentsError) {
    throw new Error("Unable to load invoice payments")
  }
  if (projectError) {
    throw new Error("Unable to load the invoice project")
  }

  const invoiceWithPayments = {
    ...invoice,
    payments: payments ?? [],
    amount_paid_cents: (payments ?? []).reduce(
      (total, payment) =>
        total + payment.subtotal_cents,
      0,
    ),
  } as PortalInvoice
  const clientProject = project
    ? ({
        ...project,
        status:
          project.workflow_stage === "approved" ||
          project.workflow_stage === "team_assigned" ||
          project.workflow_stage === "payment"
            ? project.workflow_stage
            : project.workflow_stage === "needs_details"
              ? "on_hold"
              : project.status,
      } as PortalProject)
    : null

  return (
    <CustomerInvoicePaymentPage
      profile={
        {
          ...profileResult.data,
          email: profileResult.data.email ?? user.email ?? null,
        } as PortalProfile
      }
      invoice={invoiceWithPayments}
      project={clientProject}
      invoiceTaxRatePercent={getInvoiceTaxRatePercent()}
    />
  )
}
