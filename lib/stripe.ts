import "server-only"

import Stripe from "stripe"

export class StripeConfigurationError extends Error {}

export function getInvoiceTaxRatePercent() {
  const configuredRate = process.env.INVOICE_TAX_RATE_PERCENT ?? "6.1"
  const rate = Number(configuredRate)
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new StripeConfigurationError(
      "INVOICE_TAX_RATE_PERCENT must be a number between 0 and 100",
    )
  }
  return rate
}

export function getInvoiceTaxCents(amountCents: number) {
  return Math.round((amountCents * getInvoiceTaxRatePercent()) / 100)
}

export function getInvoiceSubtotalFromPaymentCents(paymentCents: number) {
  return Math.round(
    paymentCents / (1 + getInvoiceTaxRatePercent() / 100),
  )
}

export function getStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim()

console.log("Stripe key diagnostic:", {
  exists: Boolean(secretKey),
  length: secretKey?.length ?? 0,
  prefix: secretKey?.slice(0, 8) ?? "missing",
})
  if (!secretKey) {
    throw new StripeConfigurationError("STRIPE_SECRET_KEY is not configured")
  }
  if (!secretKey.startsWith("sk_test_") && !secretKey.startsWith("sk_live_")) {
    throw new StripeConfigurationError(
      "STRIPE_SECRET_KEY must be a valid Stripe test-mode or live-mode secret key",
    )
  }
  return new Stripe(secretKey)
}

export function getAppBaseUrl() {
  const configuredUrl = process.env.APP_BASE_URL
  if (!configuredUrl) {
    throw new StripeConfigurationError("APP_BASE_URL is not configured")
  }

  let url: URL
  try {
    url = new URL(configuredUrl)
  } catch {
    throw new StripeConfigurationError("APP_BASE_URL must be a valid URL")
  }

  const isLocalHttp =
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  if (
    (!isLocalHttp && url.protocol !== "https:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  ) {
    throw new StripeConfigurationError(
      "APP_BASE_URL must be an HTTPS origin without a path",
    )
  }

  return url.origin
}
