import { NextResponse } from "next/server"
import {
  createAdminServiceClient,
} from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"
import {
  getInvoiceTaxCents,
  getInvoiceTaxRatePercent,
  getAppBaseUrl,
  getStripeClient,
  StripeConfigurationError,
} from "@/lib/stripe"
import { projectRequestDetails } from "@/lib/projects/project-request-details"

type Params = { params: Promise<{ invoiceId: string }> }
type CheckoutBody = { amountCents?: unknown }
const invoicePresentationVersion = "itemized-v1"
const formatCurrency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

const formatDate = (value: string) => {
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(parsed)
}

async function authorizeInvoiceEditor(invoiceId: string) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) {
    return {
      response: NextResponse.json(
        { error: "Sign in to manage invoice payments." },
        { status: 401 },
      ),
    }
  }

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("id,user_id")
    .eq("id", invoiceId)
    .maybeSingle()
  if (invoiceError) {
    return {
      response: NextResponse.json(
        { error: "Unable to verify this invoice." },
        { status: 503 },
      ),
    }
  }
  if (!invoice) {
    return {
      response: NextResponse.json({ error: "Invoice not found." }, { status: 404 }),
    }
  }
  if (invoice.user_id === user.id) {
    return { response: null, supabase, user, invoice, isCustomer: true }
  }

  const { data: canEditInvoices, error: permissionError } = await supabase.rpc(
    "has_permission",
    { required_permission: "invoices.edit" },
  )
  if (permissionError) {
    return {
      response: NextResponse.json(
        { error: "Unable to verify invoice permissions." },
        { status: 503 },
      ),
    }
  }
  if (!canEditInvoices) {
    return {
      response: NextResponse.json(
        { error: "You don’t have permission to manage invoice payments." },
        { status: 403 },
      ),
    }
  }

  return { response: null, supabase, user, invoice, isCustomer: false }
}

export async function POST(request: Request, { params }: Params) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) {
    return NextResponse.json({ error: "Sign in to pay this invoice." }, { status: 401 })
  }

  const { invoiceId } = await params
  const body = await request.json().catch(() => null) as CheckoutBody | null
  const amountCents = body?.amountCents
  if (
    typeof amountCents !== "number" ||
    !Number.isSafeInteger(amountCents) ||
    amountCents < 50
  ) {
    return NextResponse.json(
      { error: "Enter a payment amount of at least $0.50." },
      { status: 400 },
    )
  }

  const { data: invoice, error: invoiceError } = await supabase
    .from("invoices")
    .select("id,user_id,project_id,invoice_number,description,amount_cents,status,due_date")
    .eq("id", invoiceId)
    .maybeSingle()
  if (invoiceError) {
    return NextResponse.json(
      { error: "Unable to verify this invoice." },
      { status: 503 },
    )
  }
  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
  }

  const isCustomer = invoice.user_id === user.id
  if (!isCustomer) {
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
        { error: "You don’t have permission to create payment links." },
        { status: 403 },
      )
    }
  }

  if (!["sent", "overdue"].includes(invoice.status.toLowerCase())) {
    return NextResponse.json(
      { error: "Only sent invoices can accept payments." },
      { status: 409 },
    )
  }

  let stripe: ReturnType<typeof getStripeClient>
  let baseUrl: string
  try {
    stripe = getStripeClient()
    baseUrl = getAppBaseUrl()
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

  const admin = createAdminServiceClient()
  const { data: payments, error: paymentsError } = await admin
    .from("invoice_payments")
    .select("subtotal_cents")
    .eq("invoice_id", invoice.id)
  if (paymentsError) {
    console.error("Unable to load invoice payments:", paymentsError)
    return NextResponse.json(
      { error: "Unable to calculate the remaining invoice balance." },
      { status: 503 },
    )
  }

  const amountPaid = (payments ?? []).reduce(
    (total, payment) => total + payment.subtotal_cents,
    0,
  )
  const remainingCents = Math.max(invoice.amount_cents - amountPaid, 0)
  if (remainingCents < 50) {
    return NextResponse.json(
      { error: "This invoice has no payable balance." },
      { status: 409 },
    )
  }
  let taxRatePercent: number
  let taxCents: number
  try {
    taxRatePercent = getInvoiceTaxRatePercent()
    taxCents = getInvoiceTaxCents(amountCents)
  } catch (error) {
    if (error instanceof StripeConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 })
    }
    throw error
  }
  const totalCents = amountCents + taxCents
  const invoiceTotalCents =
    invoice.amount_cents + getInvoiceTaxCents(invoice.amount_cents)
  const paidTotalCents = (payments ?? []).reduce(
    (total, payment) => total + payment.amount_cents,
    0,
  )
  const remainingTotalCents = Math.max(invoiceTotalCents - paidTotalCents, 0)
  if (amountCents > remainingCents || totalCents > remainingTotalCents) {
    return NextResponse.json(
      { error: "Payment amount exceeds the remaining invoice balance." },
      { status: 400 },
    )
  }

  const { data: openSession, error: openSessionError } = await admin
    .from("invoice_payment_sessions")
    .select(
      "id,stripe_checkout_session_id,stripe_payment_intent_id,checkout_url,amount_cents,expires_at",
    )
    .eq("invoice_id", invoice.id)
    .eq("status", "open")
    .maybeSingle()
  if (openSessionError) {
    console.error("Unable to check active invoice payment links:", openSessionError)
    return NextResponse.json(
      { error: "Unable to check for an active payment link." },
      { status: 503 },
    )
  }

  if (openSession) {
    try {
      if (openSession.stripe_payment_intent_id) {
        const currentIntent = await stripe.paymentIntents.retrieve(
          openSession.stripe_payment_intent_id,
        )
        if (currentIntent.status === "succeeded") {
          if (
            currentIntent.metadata.source !== "tsunami_invoice" ||
            currentIntent.metadata.invoice_id !== invoice.id
          ) {
            return NextResponse.json(
              { error: "Unable to verify the completed invoice payment." },
              { status: 409 },
            )
          }
          const { error: recordError } = await admin.rpc(
            "record_stripe_invoice_payment_intent",
            {
              p_invoice_id: invoice.id,
              p_payment_intent_id: currentIntent.id,
              p_amount_cents: currentIntent.amount_received,
              p_currency: currentIntent.currency,
              p_paid_at: new Date(currentIntent.created * 1000).toISOString(),
            },
          )
          if (recordError) {
            console.error(
              "Unable to reconcile completed Stripe PaymentIntent:",
              recordError,
            )
            return NextResponse.json(
              { error: "Unable to update the confirmed payment." },
              { status: 503 },
            )
          }
          return NextResponse.json({ paymentConfirmed: true })
        }
        if (currentIntent.status === "processing") {
          return NextResponse.json(
            {
              error: "This payment is still being confirmed. Refresh before trying again.",
              paymentPending: true,
            },
            { status: 409 },
          )
        }
        if (currentIntent.status !== "canceled") {
          await stripe.paymentIntents.cancel(currentIntent.id)
        }
      } else if (openSession.stripe_checkout_session_id) {
        const currentSession = await stripe.checkout.sessions.retrieve(
          openSession.stripe_checkout_session_id,
        )

        if (currentSession.status === "open") {
          if (
            openSession.amount_cents === totalCents &&
            currentSession.metadata?.invoice_presentation_version ===
              invoicePresentationVersion
          ) {
            return NextResponse.json({ url: openSession.checkout_url })
          }
          await stripe.checkout.sessions.expire(
            openSession.stripe_checkout_session_id,
          )
        } else if (currentSession.status === "complete") {
          if (currentSession.payment_status !== "paid") {
            return NextResponse.json(
              {
                error: "This payment is still being confirmed. Refresh before trying again.",
                paymentPending: true,
              },
              { status: 409 },
            )
          }

          const paymentIntentId =
            typeof currentSession.payment_intent === "string"
              ? currentSession.payment_intent
              : currentSession.payment_intent?.id
          if (
            currentSession.metadata?.source !== "tsunami_invoice" ||
            currentSession.metadata.invoice_id !== invoice.id ||
            !paymentIntentId ||
            currentSession.amount_total === null ||
            currentSession.currency?.toLowerCase() !== "usd"
          ) {
            console.error("Completed Stripe Checkout Session does not match the invoice.")
            return NextResponse.json(
              { error: "Unable to verify the completed payment. Contact support before trying again." },
              { status: 409 },
            )
          }

          const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId)
          if (
            paymentIntent.status !== "succeeded" ||
            paymentIntent.amount_received !== currentSession.amount_total
          ) {
            return NextResponse.json(
              {
                error: "This payment is still being confirmed. Refresh before trying again.",
                paymentPending: true,
              },
              { status: 409 },
            )
          }

          const { error: paymentRecordError } = await admin.rpc(
            "record_stripe_invoice_payment",
            {
              p_invoice_id: invoice.id,
              p_checkout_session_id: currentSession.id,
              p_payment_intent_id: paymentIntent.id,
              p_amount_cents: currentSession.amount_total,
              p_currency: currentSession.currency,
              p_paid_at: new Date(paymentIntent.created * 1000).toISOString(),
            },
          )
          if (paymentRecordError) {
            console.error("Unable to reconcile completed Stripe payment:", paymentRecordError)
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
      } else {
        console.error("Active invoice payment session has no Stripe reference.")
        return NextResponse.json(
          { error: "Unable to refresh the active payment link." },
          { status: 503 },
        )
      }

      const { error: expireError } = await admin
        .from("invoice_payment_sessions")
        .update({ status: "expired" })
        .eq("id", openSession.id)
        .eq("status", "open")
      if (expireError) {
        console.error("Unable to expire the previous payment link:", expireError)
        return NextResponse.json(
          { error: "Unable to replace the active payment link." },
          { status: 503 },
        )
      }
    } catch (error) {
      console.error("Unable to refresh the Stripe Checkout Session:", error)
      return NextResponse.json(
        { error: "Unable to refresh the active payment link. Try again shortly." },
        { status: 502 },
      )
    }
  }

  const { data: customer, error: customerError } = await admin
    .from("profiles")
    .select("email,display_name,company_name")
    .eq("id", invoice.user_id)
    .maybeSingle()
  if (customerError) {
    console.error("Unable to load invoice customer email:", customerError)
    return NextResponse.json(
      { error: "Unable to prepare the customer payment page." },
      { status: 503 },
    )
  }

  let project: { name: string; description: string; due_date: string | null } | null =
    null
  if (invoice.project_id) {
    const { data: projectData, error: projectError } = await admin
      .from("projects")
      .select("name,description,due_date")
      .eq("id", invoice.project_id)
      .maybeSingle()
    if (projectError) {
      console.error("Unable to load invoice project details:", projectError)
      return NextResponse.json(
        { error: "Unable to prepare the invoice details for payment." },
        { status: 503 },
      )
    }
    project = projectData
  }

  const requestedServices = project
    ? projectRequestDetails(project.description).services
    : ""
  const billedTo =
    customer?.display_name.trim() ||
    customer?.company_name.trim() ||
    customer?.email ||
    ""
  const checkoutDescription = [
    project?.name ? `Project: ${project.name.slice(0, 50)}` : null,
    requestedServices
      ? `Requested services: ${requestedServices.slice(0, 100)}`
      : null,
    project?.due_date
      ? `Target completion: ${formatDate(project.due_date)}`
      : null,
    invoice.due_date ? `Invoice due: ${formatDate(invoice.due_date)}` : null,
    billedTo ? `Billed to: ${billedTo.slice(0, 40)}` : null,
    `Invoice total: ${formatCurrency.format(invoice.amount_cents / 100)}`,
    amountPaid > 0
      ? `Previously paid: ${formatCurrency.format(amountPaid / 100)}`
      : null,
    `Subtotal now: ${formatCurrency.format(amountCents / 100)}`,
    `Utah sales tax (${taxRatePercent}%): ${formatCurrency.format(taxCents / 100)}`,
    `Payment now: ${formatCurrency.format(totalCents / 100)}`,
    `Remaining after payment: ${formatCurrency.format(
      Math.max(remainingCents - amountCents, 0) / 100,
    )}`,
    invoice.description
      ? `Invoice description: ${invoice.description.slice(0, 60)}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ")
    .slice(0, 500)

  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 24
  let session: Awaited<ReturnType<typeof stripe.checkout.sessions.create>>
  try {
    session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        allowed_payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              unit_amount: totalCents,
              product_data: {
                name: `Invoice ${invoice.invoice_number}`,
                description:
                  checkoutDescription || "Tsunami Development services",
              },
            },
            quantity: 1,
          },
        ],
        customer_email: customer?.email ?? undefined,
        client_reference_id: invoice.id,
        metadata: {
          source: "tsunami_invoice",
          invoice_id: invoice.id,
          invoice_presentation_version: invoicePresentationVersion,
          subtotal_cents: String(amountCents),
          tax_cents: String(taxCents),
          tax_rate_percent: String(taxRatePercent),
        },
        payment_intent_data: {
          metadata: {
            source: "tsunami_invoice",
            invoice_id: invoice.id,
          },
        },
        expires_at: expiresAt,
        success_url: `${baseUrl}/portal?payment=success`,
        cancel_url: `${baseUrl}/portal?payment=cancelled`,
      },
      { idempotencyKey: `invoice-${invoice.id}-${crypto.randomUUID()}` },
    )
  } catch (error) {
    console.error("Stripe Checkout Session creation failed:", error)
    return NextResponse.json(
      { error: "Stripe could not create a payment link. Try again shortly." },
      { status: 502 },
    )
  }

  if (!session.url) {
    console.error("Stripe Checkout Session did not include a payment URL.")
    return NextResponse.json(
      { error: "Stripe did not return a payment link." },
      { status: 502 },
    )
  }

  const { error: saveError } = await admin.from("invoice_payment_sessions").insert({
    invoice_id: invoice.id,
    stripe_checkout_session_id: session.id,
    checkout_url: session.url,
    amount_cents: totalCents,
    subtotal_cents: amountCents,
    tax_cents: taxCents,
    status: "open",
    expires_at: new Date(expiresAt * 1000).toISOString(),
    created_by: user.id,
  })

  if (saveError) {
    try {
      await stripe.checkout.sessions.expire(session.id)
    } catch (expireError) {
      console.error("Could not expire an unrecorded Stripe session:", expireError)
    }

    if (saveError.code === "23505") {
      const { data: winner } = await admin
        .from("invoice_payment_sessions")
        .select("checkout_url,amount_cents")
        .eq("invoice_id", invoice.id)
        .eq("status", "open")
        .maybeSingle()
      if (winner?.amount_cents === totalCents) {
        return NextResponse.json({ url: winner.checkout_url })
      }
      return NextResponse.json(
        { error: "Another payment link is being prepared. Please try again." },
        { status: 409 },
      )
    }

    console.error("Unable to save the Stripe Checkout Session:", saveError)
    return NextResponse.json(
      { error: "Unable to save the payment link. Please try again." },
      { status: 503 },
    )
  }

  return NextResponse.json({ url: session.url }, { status: 201 })
}

export async function DELETE(_request: Request, { params }: Params) {
  const { invoiceId } = await params
  const authorization = await authorizeInvoiceEditor(invoiceId)
  if (authorization.response) return authorization.response
  if (authorization.isCustomer) {
    return NextResponse.json(
      { error: "Only invoice staff can expire payment links." },
      { status: 403 },
    )
  }

  const admin = createAdminServiceClient()
  const { data: openSession, error: sessionError } = await admin
    .from("invoice_payment_sessions")
    .select("id,stripe_checkout_session_id,stripe_payment_intent_id")
    .eq("invoice_id", invoiceId)
    .eq("status", "open")
    .maybeSingle()
  if (sessionError) {
    console.error("Unable to load the active invoice payment link:", sessionError)
    return NextResponse.json(
      { error: "Unable to expire the active payment link." },
      { status: 503 },
    )
  }
  if (!openSession) return NextResponse.json({ expired: false })

  let stripe: ReturnType<typeof getStripeClient>
  try {
    stripe = getStripeClient()
    if (openSession.stripe_payment_intent_id) {
      const paymentIntent = await stripe.paymentIntents.retrieve(
        openSession.stripe_payment_intent_id,
      )
      if (
        paymentIntent.status === "succeeded" ||
        paymentIntent.status === "processing"
      ) {
        return NextResponse.json(
          { error: "A payment is already being confirmed for this invoice." },
          { status: 409 },
        )
      }
      if (paymentIntent.status !== "canceled") {
        await stripe.paymentIntents.cancel(paymentIntent.id)
      }
    } else if (openSession.stripe_checkout_session_id) {
      const checkoutSession = await stripe.checkout.sessions.retrieve(
        openSession.stripe_checkout_session_id,
      )
      if (checkoutSession.status === "complete") {
        return NextResponse.json(
          { error: "A payment is already being confirmed for this invoice." },
          { status: 409 },
        )
      }
      if (checkoutSession.status === "open") {
        await stripe.checkout.sessions.expire(
          openSession.stripe_checkout_session_id,
        )
      }
    } else {
      console.error("Open invoice payment session has no Stripe reference.")
      return NextResponse.json(
        { error: "Unable to expire the active invoice payment." },
        { status: 503 },
      )
    }
  } catch (error) {
    if (error instanceof StripeConfigurationError) {
      return NextResponse.json(
        { error: "Stripe payments are not configured yet." },
        { status: 503 },
      )
    }
    console.error("Unable to expire the active Stripe payment:", error)
    return NextResponse.json(
      { error: "Stripe could not expire the active payment. Try again shortly." },
      { status: 502 },
    )
  }

  const { error: updateError } = await admin
    .from("invoice_payment_sessions")
    .update({ status: "expired" })
    .eq("id", openSession.id)
    .eq("status", "open")
  if (updateError) {
    console.error("Unable to mark invoice payment link as expired:", updateError)
    return NextResponse.json(
      { error: "Unable to save the expired payment link." },
      { status: 503 },
    )
  }

  return NextResponse.json({ expired: true })
}
