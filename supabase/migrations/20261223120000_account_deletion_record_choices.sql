begin;

alter table public.projects
  alter column user_id drop not null;

alter table public.projects
  drop constraint if exists projects_user_id_fkey,
  add constraint projects_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete set null;

alter table public.invoices
  alter column user_id drop not null;

alter table public.invoices
  drop constraint if exists invoices_user_id_fkey,
  add constraint invoices_user_id_fkey
    foreign key (user_id) references auth.users(id) on delete set null;

create or replace function public.prepare_account_deletion(
  p_user_id uuid,
  p_delete_projects boolean,
  p_delete_invoices boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_delete_invoices then
    delete from public.invoice_payments
    where invoice_id in (
      select id from public.invoices where user_id = p_user_id
    );

    delete from public.invoices where user_id = p_user_id;
  end if;

  if p_delete_projects then
    delete from public.projects where user_id = p_user_id;
  end if;

  update public.projects
  set user_id = null
  where user_id = p_user_id;

  update public.invoices
  set user_id = null
  where user_id = p_user_id;
end;
$$;

revoke all on function public.prepare_account_deletion(uuid, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid, boolean, boolean)
  to service_role;

commit;
