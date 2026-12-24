# Stripe invoice payments

Customers review an itemized invoice in the portal and enter card details using
Stripe Elements. This keeps partial payments available while avoiding a
Stripe-hosted Checkout redirect. Each invoice can have one open payment session
at a time; customers may make multiple card payments, including using different
cards for each payment. The invoice is marked paid only after Stripe confirms
the recorded payments cover the invoice total. Invoice staff can still create
Stripe Checkout links from the admin area.

## Configuration

Set these environment variables in the deployment environment. Use live-mode
credentials for production and test-mode credentials only for local or staging
deployments:

```text
STRIPE_SECRET_KEY=sk_live_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
APP_BASE_URL=https://tsunamidev.org
INVOICE_TAX_RATE_PERCENT=6.1
```

`APP_BASE_URL` must be the HTTPS origin only, with no path. Local development
may use `http://localhost:3000`. Never expose the Stripe secret key or webhook
secret as a
`NEXT_PUBLIC_` variable or commit real values. The publishable key is intended
for client-side Stripe Elements.

In Stripe Workbench, create a live-mode webhook endpoint at:

```text
https://tsunamidev.org/api/webhooks/stripe
```

Subscribe it to these events:

- `payment_intent.succeeded`
- `payment_intent.canceled`
- `checkout.session.completed`
- `checkout.session.async_payment_succeeded`
- `checkout.session.expired`

Copy the endpoint signing secret into `STRIPE_WEBHOOK_SECRET`.

Invoice payments add `INVOICE_TAX_RATE_PERCENT` to the customer’s payment total.
The local configuration is set to `6.1` for Utah. Update this value when the
app’s applicable Utah tax rate changes or when deploying to another tax
jurisdiction. Tax is calculated on each partial payment and recorded as part of
the Stripe payment amount.

## Database

Apply these migrations before deploying:

- `supabase/migrations/20261221000300_stripe_invoice_payments.sql`
- `supabase/migrations/20261221000400_finish_project_after_invoice_payment.sql`
- `supabase/migrations/20261221000500_sync_paid_invoice_project_status.sql`
- `supabase/migrations/20261221000600_sync_paid_invoice_from_payment_ledger.sql`
- `supabase/migrations/20261221000700_enable_billing_realtime.sql`
- `supabase/migrations/20261221000800_enable_project_profile_realtime.sql`
- `supabase/migrations/20261222054104_stripe_invoice_payment_intents.sql`

The new payment-intent migration allows invoice payment sessions to use either
Stripe Checkout or PaymentIntents and records successful embedded card
payments in the existing ledger. The other migrations synchronize fully paid
invoices and their associated projects and enable Realtime notifications for
invoice, payment, project, project-update, and profile changes. Partial
payments do not finish a project. Realtime uses the existing RLS policies.

Customers can pay the remaining balance or enter a smaller partial amount from
the customer portal. Invoice staff can generate a separate Checkout link from
the invoice actions menu. Stripe email delivery is not enabled.
