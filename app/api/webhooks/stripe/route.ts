import { NextResponse } from "next/server"
import type Stripe from "stripe"
import { createAdminServiceClient } from "@/lib/supabase/admin-account-management"
import {
  getStripeClient,
  StripeConfigurationError,
} from "@/lib/stripe"
import { notifyProjectStageTransition } from "@/lib/email/project-stage-notifications"

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature")
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!signature || !webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook configuration is unavailable." },
      { status: 503 },
    )
  }

  const rawBody = await request.text()
  let event: Stripe.Event
  try {
    event = getStripeClient().webhooks.constructEvent(
      rawBody,
      signature,
      webhookSecret,
    )
  } catch (error) {
    if (error instanceof StripeConfigurationError) {
      console.error("Stripe webhook configuration is incomplete:", error.message)
      return NextResponse.json(
        { error: "Stripe webhook configuration is unavailable." },
        { status: 503 },
      )
    }
    console.error("Stripe webhook signature verification failed:", error)
    return NextResponse.json(
      { error: "Invalid Stripe webhook signature." },
      { status: 400 },
    )
  }

  const admin = createAdminServiceClient()

  if (event.type === "payment_intent.canceled") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent
    if (paymentIntent.metadata.source !== "tsunami_invoice") {
      return NextResponse.json({ received: true })
    }

    const { error } = await admin
      .from("invoice_payment_sessions")
      .update({ status: "expired" })
      .eq("stripe_payment_intent_id", paymentIntent.id)
      .eq("status", "open")
    if (error) {
      console.error("Unable to record canceled Stripe PaymentIntent:", error)
      return NextResponse.json(
        { error: "Unable to update the invoice payment." },
        { status: 500 },
      )
    }

    const { data: paidInvoice } = await admin.from("invoices").select("project_id").eq("id", invoiceId).maybeSingle()
    if (paidInvoice?.project_id) {
      await notifyProjectStageTransition({ projectId: paidInvoice.project_id, previousStage: null, nextStage: "finished", siteUrl: new URL(request.url).origin })
    }

    return NextResponse.json({ received: true })
  }

  if (event.type === "payment_intent.succeeded") {
    const paymentIntent = event.data.object as Stripe.PaymentIntent
    if (paymentIntent.metadata.source !== "tsunami_invoice") {
      return NextResponse.json({ received: true })
    }

    const invoiceId = paymentIntent.metadata.invoice_id
    if (
      !invoiceId ||
      paymentIntent.amount_received !== paymentIntent.amount ||
      paymentIntent.currency.toLowerCase() !== "usd"
    ) {
      console.error("Stripe PaymentIntent has incomplete invoice metadata.")
      return NextResponse.json(
        { error: "Stripe payment metadata is incomplete." },
        { status: 400 },
      )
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
    if (error) {
      console.error("Unable to record confirmed Stripe PaymentIntent:", error)
      return NextResponse.json(
        { error: "Unable to record the payment." },
        { status: 500 },
      )
    }

    return NextResponse.json({ received: true })
  }

  if (event.type === "checkout.session.expired") {
    const session = event.data.object as Stripe.Checkout.Session
    if (session.metadata?.source !== "tsunami_invoice") {
      return NextResponse.json({ received: true })
    }

    const { error } = await admin
      .from("invoice_payment_sessions")
      .update({ status: "expired" })
      .eq("stripe_checkout_session_id", session.id)
      .eq("status", "open")
    if (error) {
      console.error("Unable to record expired Stripe Checkout Session:", error)
      return NextResponse.json(
        { error: "Unable to update the payment session." },
        { status: 500 },
      )
    }

    return NextResponse.json({ received: true })
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    return NextResponse.json({ received: true })
  }

  const session = event.data.object as Stripe.Checkout.Session
  if (session.metadata?.source !== "tsunami_invoice") {
    return NextResponse.json({ received: true })
  }
  if (session.payment_status !== "paid") {
    return NextResponse.json({ received: true })
  }

  const invoiceId = session.metadata.invoice_id
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id

  if (
    !invoiceId ||
    !paymentIntentId ||
    session.amount_total === null ||
    !session.currency
  ) {
    console.error("Stripe completed session has incomplete invoice metadata.")
    return NextResponse.json(
      { error: "Stripe payment metadata is incomplete." },
      { status: 400 },
    )
  }

  const { error } = await admin.rpc("record_stripe_invoice_payment", {
    p_invoice_id: invoiceId,
    p_checkout_session_id: session.id,
    p_payment_intent_id: paymentIntentId,
    p_amount_cents: session.amount_total,
    p_currency: session.currency,
    p_paid_at: new Date(event.created * 1000).toISOString(),
  })

  if (error) {
    console.error("Unable to record confirmed Stripe payment:", error)
    return NextResponse.json(
      { error: "Unable to record the payment." },
      { status: 500 },
    )
  }

  const { data: paidInvoice } = await admin.from("invoices").select("project_id").eq("id", invoiceId).maybeSingle()
  if (paidInvoice?.project_id) {
    await notifyProjectStageTransition({ projectId: paidInvoice.project_id, previousStage: null, nextStage: "finished", siteUrl: new URL(request.url).origin })
  }

  return NextResponse.json({ received: true })
}
