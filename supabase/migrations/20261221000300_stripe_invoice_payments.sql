begin;

create table public.invoice_payment_sessions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  stripe_checkout_session_id text not null unique,
  checkout_url text not null,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'open'
    check (status in ('open', 'complete', 'expired')),
  expires_at timestamptz not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create unique index invoice_payment_sessions_one_open_per_invoice
  on public.invoice_payment_sessions(invoice_id)
  where status = 'open';

create index invoice_payment_sessions_invoice_id_idx
  on public.invoice_payment_sessions(invoice_id);

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  stripe_checkout_session_id text not null unique,
  stripe_payment_intent_id text not null unique,
  amount_cents integer not null check (amount_cents > 0),
  currency text not null default 'usd' check (currency = 'usd'),
  paid_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index invoice_payments_invoice_id_paid_at_idx
  on public.invoice_payments(invoice_id, paid_at);

alter table public.invoice_payment_sessions enable row level security;
alter table public.invoice_payments enable row level security;

grant select on public.invoice_payment_sessions to authenticated;
grant select on public.invoice_payments to authenticated;
grant all on public.invoice_payment_sessions to service_role;
grant all on public.invoice_payments to service_role;

create policy invoice_payment_sessions_select_owner_or_staff
  on public.invoice_payment_sessions for select to authenticated
  using (
    public.is_account_active()
    and exists (
      select 1
      from public.invoices i
      where i.id = invoice_payment_sessions.invoice_id
        and (
          i.user_id = (select auth.uid())
          or public.has_permission('invoices.view')
        )
    )
  );

create policy invoice_payments_select_owner_or_staff
  on public.invoice_payments for select to authenticated
  using (
    public.is_account_active()
    and exists (
      select 1
      from public.invoices i
      where i.id = invoice_payments.invoice_id
        and (
          i.user_id = (select auth.uid())
          or public.has_permission('invoices.view')
        )
    )
  );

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
  v_total_paid bigint;
begin
  if p_amount_cents is null or p_amount_cents <= 0
    or lower(coalesce(p_currency, '')) <> 'usd'
    or p_checkout_session_id is null
    or p_payment_intent_id is null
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
      and stripe_checkout_session_id = p_checkout_session_id
    for update;

  if not found or v_session.amount_cents <> p_amount_cents then
    raise exception 'Stripe session does not match the invoice payment';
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
    p_checkout_session_id,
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
      and p.stripe_checkout_session_id = p_checkout_session_id
      and p.stripe_payment_intent_id = p_payment_intent_id
      and p.amount_cents = p_amount_cents
  ) then
    raise exception 'Stripe payment was already recorded with different details';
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
      where id = p_invoice_id;
  end if;
end;
$$;

revoke all on function public.record_stripe_invoice_payment(
  uuid, text, text, integer, text, timestamptz
) from public, anon, authenticated;
grant execute on function public.record_stripe_invoice_payment(
  uuid, text, text, integer, text, timestamptz
) to service_role;

create or replace function public.protect_invoice_payment_totals()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_total_paid bigint;
  v_has_open_session boolean;
begin
  select coalesce(sum(amount_cents), 0)
    into v_total_paid
    from public.invoice_payments
    where invoice_id = old.id;

  select exists (
    select 1
    from public.invoice_payment_sessions
    where invoice_id = old.id
      and status = 'open'
  )
  into v_has_open_session;

  if new.amount_cents is distinct from old.amount_cents
    and (v_total_paid > 0 or v_has_open_session)
  then
    raise exception 'Invoice amount cannot be changed while payments are recorded or a payment link is open';
  end if;

  if new.user_id is distinct from old.user_id
    and (v_total_paid > 0 or v_has_open_session)
  then
    raise exception 'Invoice customer cannot be changed while payments are recorded or a payment link is open';
  end if;

  if new.amount_cents < v_total_paid then
    raise exception 'Invoice total cannot be less than payments already received';
  end if;

  if old.status <> 'paid'
  and new.status = 'paid'
  and v_total_paid < new.amount_cents
then
    raise exception 'Invoice has an outstanding balance';
  end if;

  if old.status <> 'cancelled'
    and new.status = 'cancelled'
    and v_total_paid > 0
  then
    raise exception 'An invoice with recorded payments cannot be cancelled';
  end if;

  return new;
end;
$$;

create trigger protect_invoice_payment_totals
  before update of amount_cents, status, user_id on public.invoices
  for each row
  execute function public.protect_invoice_payment_totals();

commit;
