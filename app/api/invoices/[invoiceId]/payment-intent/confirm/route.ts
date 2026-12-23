import { NextResponse } from "next/server"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"
import { getStripeClient, StripeConfigurationError } from "@/lib/stripe"

type Params = { params: Promise<{ invoiceId: string }> }
type ConfirmBody = { paymentIntentId?: unknown }

export async function POST(request: Request, { params }: Params) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) {
    return NextResponse.json(
      { error: "Sign in to confirm this payment." },
      { status: 401 },
    )
  }

  const { invoiceId } = await params
  const body = (await request.json().catch(() => null)) as ConfirmBody | null
  if (
    typeof body?.paymentIntentId !== "string" ||
    !body.paymentIntentId.startsWith("pi_")
  ) {
    return NextResponse.json(
      { error: "A valid Stripe payment reference is required." },
      { status: 400 },
    )
  }

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("id,user_id")
    .eq("id", invoiceId)
    .maybeSingle()
  if (invoiceError) {
    return NextResponse.json(
      { error: "Unable to verify this invoice." },
      { status: 503 },
    )
  }
  if (!invoice) {
    return NextResponse.json(
      { error: "Invoice not found." },
      { status: 404 },
    )
  }

  if (invoice.user_id !== user.id) {
    const { data: canEditInvoices, error: permissionError } =
      await supabase.rpc("has_permission", {
        required_permission: "invoices.edit",
      })
    if (permissionError) {
      return NextResponse.json(
        { error: "Unable to verify invoice permissions." },
        { status: 503 },
      )
    }
    if (!canEditInvoices) {
      return NextResponse.json(
        { error: "You don’t have permission to confirm this payment." },
        { status: 403 },
      )
    }
  }

  let stripe: ReturnType<typeof getStripeClient>
  try {
    stripe = getStripeClient()
  } catch (error) {
    if (error instanceof StripeConfigurationError) {
      console.error("Stripe payment configuration is incomplete:", error.message)
      return NextResponse.json(
        { error: "Stripe payments are not configured yet." },
        { status: 503 },
      )
    }
    throw error
  }

  let paymentIntent: Awaited<
    ReturnType<typeof stripe.paymentIntents.retrieve>
  >
  try {
    paymentIntent = await stripe.paymentIntents.retrieve(
      body.paymentIntentId,
    )
  } catch (error) {
    console.error("Unable to retrieve Stripe PaymentIntent:", error)
    return NextResponse.json(
      { error: "Unable to verify the Stripe payment." },
      { status: 502 },
    )
  }

  if (
    paymentIntent.metadata.source !== "tsunami_invoice" ||
    paymentIntent.metadata.invoice_id !== invoice.id
  ) {
    return NextResponse.json(
      { error: "This payment does not match the invoice." },
      { status: 409 },
    )
  }
  if (paymentIntent.status === "processing") {
    return NextResponse.json(
      { paymentPending: true },
      { status: 202 },
    )
  }
  if (
    paymentIntent.status !== "succeeded" ||
    paymentIntent.amount_received !== paymentIntent.amount ||
    paymentIntent.currency.toLowerCase() !== "usd"
  ) {
    return NextResponse.json(
      { error: "Stripe has not confirmed this payment yet." },
      { status: 409 },
    )
  }

  const admin = createAdminServiceClient()
  const { error: recordError } = await admin.rpc(
    "record_stripe_invoice_payment_intent",
    {
      p_invoice_id: invoice.id,
      p_payment_intent_id: paymentIntent.id,
      p_amount_cents: paymentIntent.amount_received,
      p_currency: paymentIntent.currency,
      p_paid_at: new Date(paymentIntent.created * 1000).toISOString(),
    },
  )
  if (recordError) {
    console.error("Unable to record confirmed Stripe PaymentIntent:", recordError)
    return NextResponse.json(
      {
        error: "Stripe confirms this payment, but the invoice update is still processing. Do not pay again; refresh shortly.",
        paymentPending: true,
      },
      { status: 503 },
    )
  }

  return NextResponse.json({ paymentConfirmed: true })
}
