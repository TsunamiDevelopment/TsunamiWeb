import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import { createClient } from "@/lib/supabase/server"
import {
  getInvoiceTaxCents,
  getInvoiceTaxRatePercent,
  getStripeClient,
  StripeConfigurationError,
} from "@/lib/stripe"

type Params = { params: Promise<{ invoiceId: string }> }
type PaymentBody = { amountCents?: unknown }

async function recordCompletedPayment(
  admin: ReturnType<typeof createAdminServiceClient>,
  paymentIntent: Stripe.PaymentIntent,
  invoiceId: string,
) {
  if (
    paymentIntent.metadata.source !== "tsunami_invoice" ||
    paymentIntent.metadata.invoice_id !== invoiceId ||
    paymentIntent.status !== "succeeded" ||
    paymentIntent.amount_received !== paymentIntent.amount ||
    paymentIntent.currency.toLowerCase() !== "usd"
  ) {
    return new Error("Stripe payment intent does not match the invoice.")
  }

  const { error } = await admin.rpc(
    "record_stripe_invoice_payment_intent",
    {
      p_invoice_id: invoiceId,
      p_payment_intent_id: paymentIntent.id,
      p_amount_cents: paymentIntent.amount_received,
      p_currency: paymentIntent.currency,
      p_paid_at: new Date(paymentIntent.created * 1000).toISOString(),
    },
  )

  return error
}

async function markSessionExpired(
  admin: ReturnType<typeof createAdminServiceClient>,
  sessionId: string,
) {
  const { error } = await admin
    .from("invoice_payment_sessions")
    .update({ status: "expired" })
    .eq("id", sessionId)
    .eq("status", "open")

  return error
}

export async function POST(request: Request, { params }: Params) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()
  if (userError || !user) {
    return NextResponse.json(
      { error: "Sign in to pay this invoice." },
      { status: 401 },
    )
  }

  const { invoiceId } = await params
  const body = (await request.json().catch(() => null)) as PaymentBody | null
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
    .select("id,user_id,invoice_number,amount_cents,status")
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
        { error: "You don’t have permission to create invoice payments." },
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
      "id,stripe_checkout_session_id,stripe_payment_intent_id,amount_cents,expires_at",
    )
    .eq("invoice_id", invoice.id)
    .eq("status", "open")
    .maybeSingle()
  if (openSessionError) {
    console.error("Unable to check active invoice payments:", openSessionError)
    return NextResponse.json(
      { error: "Unable to check for an active invoice payment." },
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
          const recordError = await recordCompletedPayment(
            admin,
            currentIntent,
            invoice.id,
          )
          if (recordError) {
            console.error(
              "Unable to reconcile completed Stripe payment:",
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

        const sessionExpired =
          new Date(openSession.expires_at).getTime() <= Date.now()
        if (
          !sessionExpired &&
          openSession.amount_cents === totalCents &&
          currentIntent.client_secret &&
          [
            "requires_payment_method",
            "requires_confirmation",
            "requires_action",
          ].includes(currentIntent.status)
        ) {
          return NextResponse.json({
            clientSecret: currentIntent.client_secret,
            subtotalCents: amountCents,
            taxCents,
            totalCents,
          })
        }

        if (currentIntent.status !== "canceled") {
          await stripe.paymentIntents.cancel(currentIntent.id)
        }
      } else if (openSession.stripe_checkout_session_id) {
        const currentSession = await stripe.checkout.sessions.retrieve(
          openSession.stripe_checkout_session_id,
        )

        if (currentSession.status === "complete") {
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
            return NextResponse.json(
              { error: "Unable to verify the completed payment." },
              { status: 409 },
            )
          }

          const paymentIntent =
            await stripe.paymentIntents.retrieve(paymentIntentId)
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

          const { error: recordError } = await admin.rpc(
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
          if (recordError) {
            console.error(
              "Unable to reconcile completed Stripe Checkout Session:",
              recordError,
            )
            return NextResponse.json(
              { error: "Unable to update the confirmed payment." },
              { status: 503 },
            )
          }
          return NextResponse.json({ paymentConfirmed: true })
        }

        if (currentSession.status === "open") {
          await stripe.checkout.sessions.expire(currentSession.id)
        }
      } else {
        console.error("Active invoice payment session has no Stripe reference.")
        return NextResponse.json(
          { error: "Unable to refresh the active invoice payment." },
          { status: 503 },
        )
      }

      const expireError = await markSessionExpired(admin, openSession.id)
      if (expireError) {
        console.error("Unable to expire the previous invoice payment:", expireError)
        return NextResponse.json(
          { error: "Unable to replace the active invoice payment." },
          { status: 503 },
        )
      }
    } catch (error) {
      console.error("Unable to refresh the active invoice payment:", error)
      return NextResponse.json(
        { error: "Unable to refresh the active invoice payment. Try again shortly." },
        { status: 502 },
      )
    }
  }

  let paymentIntent: Stripe.PaymentIntent
  try {
    paymentIntent = await stripe.paymentIntents.create(
      {
        amount: totalCents,
        currency: "usd",
        allowed_payment_method_types: ["card"],
        description: `Invoice ${invoice.invoice_number} payment`,
        metadata: {
          source: "tsunami_invoice",
          invoice_id: invoice.id,
          subtotal_cents: String(amountCents),
          tax_cents: String(taxCents),
          tax_rate_percent: String(taxRatePercent),
        },
      },
      { idempotencyKey: `invoice-${invoice.id}-${crypto.randomUUID()}` },
    )
  } catch (error) {
    console.error("Stripe PaymentIntent creation failed:", error)
    return NextResponse.json(
      { error: "Stripe could not prepare the invoice payment. Try again shortly." },
      { status: 502 },
    )
  }

  if (!paymentIntent.client_secret) {
    try {
      await stripe.paymentIntents.cancel(paymentIntent.id)
    } catch (error) {
      console.error("Unable to cancel a PaymentIntent without a client secret:", error)
    }
    console.error("Stripe PaymentIntent did not include a client secret.")
    return NextResponse.json(
      { error: "Stripe did not return a secure payment form." },
      { status: 502 },
    )
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
  const { error: saveError } = await admin
    .from("invoice_payment_sessions")
    .insert({
      invoice_id: invoice.id,
      stripe_checkout_session_id: null,
      stripe_payment_intent_id: paymentIntent.id,
      checkout_url: null,
      amount_cents: totalCents,
      subtotal_cents: amountCents,
      tax_cents: taxCents,
      status: "open",
      expires_at: expiresAt,
      created_by: user.id,
    })

  if (saveError) {
    try {
      await stripe.paymentIntents.cancel(paymentIntent.id)
    } catch (error) {
      console.error("Unable to cancel an unrecorded PaymentIntent:", error)
    }

    if (saveError.code === "23505") {
      const { data: winner, error: winnerError } = await admin
        .from("invoice_payment_sessions")
        .select("stripe_payment_intent_id,amount_cents")
        .eq("invoice_id", invoice.id)
        .eq("status", "open")
        .maybeSingle()
      if (winnerError) {
        console.error("Unable to load the concurrent invoice payment:", winnerError)
        return NextResponse.json(
          { error: "Unable to load the active invoice payment." },
          { status: 503 },
        )
      }
      if (
        winner?.stripe_payment_intent_id &&
        winner.amount_cents === totalCents
      ) {
        try {
          const currentWinner = await stripe.paymentIntents.retrieve(
            winner.stripe_payment_intent_id,
          )
          if (currentWinner.client_secret) {
            return NextResponse.json({
              clientSecret: currentWinner.client_secret,
              subtotalCents: amountCents,
              taxCents,
              totalCents,
            })
          }
        } catch (error) {
          console.error("Unable to refresh the concurrent PaymentIntent:", error)
        }
      }
      return NextResponse.json(
        { error: "Another invoice payment is being prepared. Please try again." },
        { status: 409 },
      )
    }

    console.error("Unable to save the Stripe PaymentIntent:", saveError)
    return NextResponse.json(
      { error: "Unable to save the invoice payment. Please try again." },
      { status: 503 },
    )
  }

  return NextResponse.json(
    {
      clientSecret: paymentIntent.client_secret,
      subtotalCents: amountCents,
      taxCents,
      totalCents,
    },
    { status: 201 },
  )
}
