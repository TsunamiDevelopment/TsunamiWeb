begin;

alter table public.invoice_payment_sessions
  alter column stripe_checkout_session_id drop not null,
  alter column checkout_url drop not null,
  add column stripe_payment_intent_id text unique,
  add constraint invoice_payment_sessions_provider_check
    check (
      (
        stripe_checkout_session_id is not null
        and checkout_url is not null
        and stripe_payment_intent_id is null
      )
      or (
        stripe_checkout_session_id is null
        and checkout_url is null
        and stripe_payment_intent_id is not null
      )
    );

alter table public.invoice_payments
  alter column stripe_checkout_session_id drop not null;

create or replace function public.record_stripe_invoice_payment_intent(
  p_invoice_id uuid,
  p_payment_intent_id text,
  p_amount_cents integer,
  p_currency text,
  p_paid_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice public.invoices%rowtype;
  v_session public.invoice_payment_sessions%rowtype;
  v_inserted integer;
  v_total_paid bigint;
begin
  if p_invoice_id is null
    or p_payment_intent_id is null
    or p_amount_cents is null
    or p_amount_cents <= 0
    or lower(coalesce(p_currency, '')) <> 'usd'
    or p_paid_at is null
  then
    raise exception 'Invalid Stripe payment details';
  end if;

  select *
    into v_invoice
    from public.invoices
    where id = p_invoice_id
    for update;

  if not found then
    raise exception 'Invoice not found';
  end if;

  select *
    into v_session
    from public.invoice_payment_sessions
    where invoice_id = p_invoice_id
      and stripe_payment_intent_id = p_payment_intent_id
      and status in ('open', 'complete')
    for update;

  if not found or v_session.amount_cents <> p_amount_cents then
    raise exception 'Stripe payment intent does not match the invoice payment';
  end if;

  insert into public.invoice_payments (
    invoice_id,
    stripe_checkout_session_id,
    stripe_payment_intent_id,
    amount_cents,
    currency,
    paid_at
  )
  values (
    p_invoice_id,
    null,
    p_payment_intent_id,
    p_amount_cents,
    'usd',
    p_paid_at
  )
  on conflict do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 and not exists (
    select 1
    from public.invoice_payments p
    where p.invoice_id = p_invoice_id
      and p.stripe_payment_intent_id = p_payment_intent_id
      and p.amount_cents = p_amount_cents
  ) then
    raise exception 'Stripe payment intent was already recorded with different details';
  end if;

  update public.invoice_payment_sessions
    set status = 'complete'
    where id = v_session.id;

  select coalesce(sum(amount_cents), 0)
    into v_total_paid
    from public.invoice_payments
    where invoice_id = p_invoice_id;

  if v_total_paid >= v_invoice.amount_cents then
    update public.invoices
      set status = 'paid',
          updated_at = now()
      where id = p_invoice_id
        and lower(coalesce(status, '')) <> 'paid';
  end if;
end;
$$;

revoke all on function public.record_stripe_invoice_payment_intent(
  uuid, text, integer, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.record_stripe_invoice_payment_intent(
  uuid, text, integer, text, timestamptz
) to service_role;

commit;
