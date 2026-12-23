begin;

create or replace function public.sync_invoice_status_from_payment_ledger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice_amount_cents integer;
  v_total_paid_cents bigint;
begin
  select amount_cents
    into v_invoice_amount_cents
    from public.invoices
    where id = new.invoice_id
    for update;

  if not found then
    raise exception 'Invoice not found for recorded payment';
  end if;

  select coalesce(sum(amount_cents), 0)
    into v_total_paid_cents
    from public.invoice_payments
    where invoice_id = new.invoice_id;

  if v_total_paid_cents > 0
    and v_total_paid_cents >= v_invoice_amount_cents
  then
    update public.invoices
      set status = 'paid',
          updated_at = now()
      where id = new.invoice_id
        and lower(coalesce(status, '')) <> 'paid';
  end if;

  return new;
end;
$$;

drop trigger if exists sync_invoice_status_from_payment_ledger
  on public.invoice_payments;

create trigger sync_invoice_status_from_payment_ledger
  after insert on public.invoice_payments
  for each row
  execute function public.sync_invoice_status_from_payment_ledger();

with fully_paid_invoices as (
  select i.id
  from public.invoices i
  join public.invoice_payments p on p.invoice_id = i.id
  group by i.id, i.amount_cents, i.status
  having sum(p.amount_cents) >= i.amount_cents
    and sum(p.amount_cents) > 0
    and lower(coalesce(i.status, '')) <> 'paid'
)
update public.invoices i
  set status = 'paid',
      updated_at = now()
  from fully_paid_invoices f
  where i.id = f.id;

commit;
