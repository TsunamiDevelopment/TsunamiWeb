begin;

-- invoices.amount_cents is the pre-tax service subtotal. Stripe charges the
-- tax-inclusive amount, so keep both values in the payment ledger instead of
-- comparing a Stripe total directly with the invoice subtotal.
alter table public.invoice_payment_sessions
  add column if not exists subtotal_cents integer,
  add column if not exists tax_cents integer;

alter table public.invoice_payments
  add column if not exists subtotal_cents integer,
  add column if not exists tax_cents integer;

-- Older rows were created before the ledger stored the split. The application
-- tax rate has been 6.1% for those payments; round the inverse calculation so
-- the historical tax-inclusive charge maps back to its invoice subtotal.
update public.invoice_payment_sessions
set subtotal_cents = round(amount_cents / 1.061),
    tax_cents = amount_cents - round(amount_cents / 1.061)
where subtotal_cents is null;

update public.invoice_payments
set subtotal_cents = round(amount_cents / 1.061),
    tax_cents = amount_cents - round(amount_cents / 1.061)
where subtotal_cents is null;

alter table public.invoice_payment_sessions
  alter column subtotal_cents set not null,
  alter column tax_cents set not null,
  add constraint invoice_payment_sessions_subtotal_check check (subtotal_cents > 0),
  add constraint invoice_payment_sessions_tax_check check (tax_cents >= 0),
  add constraint invoice_payment_sessions_amount_split_check
    check (subtotal_cents + tax_cents = amount_cents);

alter table public.invoice_payments
  alter column subtotal_cents set not null,
  alter column tax_cents set not null,
  add constraint invoice_payments_subtotal_check check (subtotal_cents > 0),
  add constraint invoice_payments_tax_check check (tax_cents >= 0),
  add constraint invoice_payments_amount_split_check
    check (subtotal_cents + tax_cents = amount_cents);

create or replace function public.record_stripe_invoice_payment(
  p_invoice_id uuid,
  p_checkout_session_id text,
  p_payment_intent_id text,
  p_amount_cents integer,
  p_currency text,
  p_paid_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices%rowtype;
  v_session public.invoice_payment_sessions%rowtype;
  v_inserted integer;
  v_total_paid_subtotal bigint;
begin
  if p_amount_cents is null or p_amount_cents <= 0
    or lower(coalesce(p_currency, '')) <> 'usd'
    or p_checkout_session_id is null
    or p_payment_intent_id is null
    or p_paid_at is null
  then
    raise exception 'Invalid Stripe payment details';
  end if;

  select * into v_invoice
  from public.invoices
  where id = p_invoice_id
  for update;

  if not found then
    raise exception 'Invoice not found';
  end if;

  select * into v_session
  from public.invoice_payment_sessions
  where invoice_id = p_invoice_id
    and stripe_checkout_session_id = p_checkout_session_id
    and status in ('open', 'complete')
  for update;

  if not found or v_session.amount_cents <> p_amount_cents then
    raise exception 'Stripe session does not match the invoice payment';
  end if;

  insert into public.invoice_payments (
    invoice_id, stripe_checkout_session_id, stripe_payment_intent_id,
    amount_cents, subtotal_cents, tax_cents, currency, paid_at
  )
  values (
    p_invoice_id, p_checkout_session_id, p_payment_intent_id,
    p_amount_cents, v_session.subtotal_cents, v_session.tax_cents, 'usd', p_paid_at
  )
  on conflict do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 and not exists (
    select 1 from public.invoice_payments p
    where p.invoice_id = p_invoice_id
      and p.stripe_payment_intent_id = p_payment_intent_id
      and p.amount_cents = p_amount_cents
      and p.subtotal_cents = v_session.subtotal_cents
  ) then
    raise exception 'Stripe payment was already recorded with different details';
  end if;

  update public.invoice_payment_sessions
  set status = 'complete'
  where id = v_session.id;

  select coalesce(sum(subtotal_cents), 0) into v_total_paid_subtotal
  from public.invoice_payments
  where invoice_id = p_invoice_id;

  if v_total_paid_subtotal >= v_invoice.amount_cents then
    update public.invoices
    set status = 'paid', updated_at = now()
    where id = p_invoice_id
      and lower(coalesce(status, '')) <> 'paid';
  end if;
end;
$$;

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
set search_path = public, pg_temp
as $$
declare
  v_invoice public.invoices%rowtype;
  v_session public.invoice_payment_sessions%rowtype;
  v_inserted integer;
  v_total_paid_subtotal bigint;
begin
  if p_invoice_id is null or p_payment_intent_id is null
    or p_amount_cents is null or p_amount_cents <= 0
    or lower(coalesce(p_currency, '')) <> 'usd' or p_paid_at is null
  then
    raise exception 'Invalid Stripe payment details';
  end if;

  select * into v_invoice from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'Invoice not found'; end if;

  select * into v_session
  from public.invoice_payment_sessions
  where invoice_id = p_invoice_id
    and stripe_payment_intent_id = p_payment_intent_id
    and status in ('open', 'complete')
  for update;

  if not found or v_session.amount_cents <> p_amount_cents then
    raise exception 'Stripe payment intent does not match the invoice payment';
  end if;

  insert into public.invoice_payments (
    invoice_id, stripe_checkout_session_id, stripe_payment_intent_id,
    amount_cents, subtotal_cents, tax_cents, currency, paid_at
  )
  values (
    p_invoice_id, null, p_payment_intent_id,
    p_amount_cents, v_session.subtotal_cents, v_session.tax_cents, 'usd', p_paid_at
  )
  on conflict do nothing;

  get diagnostics v_inserted = row_count;

  if v_inserted = 0 and not exists (
    select 1 from public.invoice_payments p
    where p.invoice_id = p_invoice_id
      and p.stripe_payment_intent_id = p_payment_intent_id
      and p.amount_cents = p_amount_cents
      and p.subtotal_cents = v_session.subtotal_cents
  ) then
    raise exception 'Stripe payment intent was already recorded with different details';
  end if;

  update public.invoice_payment_sessions set status = 'complete' where id = v_session.id;

  select coalesce(sum(subtotal_cents), 0) into v_total_paid_subtotal
  from public.invoice_payments where invoice_id = p_invoice_id;

  if v_total_paid_subtotal >= v_invoice.amount_cents then
    update public.invoices
    set status = 'paid', updated_at = now()
    where id = p_invoice_id
      and lower(coalesce(status, '')) <> 'paid';
  end if;
end;
$$;

create or replace function public.protect_invoice_payment_totals()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total_paid_subtotal bigint;
  v_has_open_session boolean;
begin
  select coalesce(sum(subtotal_cents), 0) into v_total_paid_subtotal
  from public.invoice_payments where invoice_id = old.id;

  select exists (
    select 1 from public.invoice_payment_sessions
    where invoice_id = old.id and status = 'open'
  ) into v_has_open_session;

  if new.amount_cents is distinct from old.amount_cents
    and (v_total_paid_subtotal > 0 or v_has_open_session) then
    raise exception 'Invoice amount cannot be changed while payments are recorded or a payment link is open';
  end if;

  if new.user_id is distinct from old.user_id
    and (v_total_paid_subtotal > 0 or v_has_open_session) then
    raise exception 'Invoice customer cannot be changed while payments are recorded or a payment link is open';
  end if;

  if new.amount_cents < v_total_paid_subtotal then
    raise exception 'Invoice total cannot be less than payments already received';
  end if;

  if old.status <> 'paid' and new.status = 'paid'
    and v_total_paid_subtotal < new.amount_cents then
    raise exception 'Invoice has an outstanding balance';
  end if;

  if old.status <> 'cancelled' and new.status = 'cancelled'
    and v_total_paid_subtotal > 0 then
    raise exception 'An invoice with recorded payments cannot be cancelled';
  end if;

  return new;
end;
$$;

create or replace function public.sync_invoice_status_from_payment_ledger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice_amount_cents integer;
  v_total_paid_subtotal bigint;
begin
  select amount_cents into v_invoice_amount_cents
  from public.invoices where id = new.invoice_id for update;
  if not found then raise exception 'Invoice not found for recorded payment'; end if;

  select coalesce(sum(subtotal_cents), 0) into v_total_paid_subtotal
  from public.invoice_payments where invoice_id = new.invoice_id;

  if v_total_paid_subtotal > 0 and v_total_paid_subtotal >= v_invoice_amount_cents then
    update public.invoices set status = 'paid', updated_at = now()
    where id = new.invoice_id and lower(coalesce(status, '')) <> 'paid';
  end if;
  return new;
end;
$$;

revoke all on function public.record_stripe_invoice_payment(uuid, text, text, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_stripe_invoice_payment(uuid, text, text, integer, text, timestamptz)
  to service_role;
revoke all on function public.record_stripe_invoice_payment_intent(uuid, text, integer, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_stripe_invoice_payment_intent(uuid, text, integer, text, timestamptz)
  to service_role;

commit;
