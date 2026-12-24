begin;

drop function if exists public.delete_project_with_invoice(uuid);

create function public.delete_project_with_invoice(
  p_project_id uuid,
  p_delete_attached_invoice boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_project_exists boolean;
  v_has_paid_invoice boolean;
  v_has_invoice_payments boolean;
begin
  if not (public.is_admin() or public.has_permission('projects.delete')) then
    raise exception 'You do not have permission to delete projects';
  end if;

  select true into v_project_exists
  from public.projects
  where id = p_project_id
  for update;

  if not coalesce(v_project_exists, false) then
    raise exception 'Project not found';
  end if;

  if p_delete_attached_invoice then
    select exists (
      select 1
      from public.invoices i
      where i.project_id = p_project_id
        and lower(coalesce(i.status, '')) = 'paid'
    ) into v_has_paid_invoice;

    select exists (
      select 1
      from public.invoice_payments p
      join public.invoices i on i.id = p.invoice_id
      where i.project_id = p_project_id
    ) into v_has_invoice_payments;

    if v_has_paid_invoice or v_has_invoice_payments then
      raise exception 'This project has an invoice with recorded payments and cannot be deleted';
    end if;

    delete from public.invoices where project_id = p_project_id;
  end if;

  delete from public.projects where id = p_project_id;

  return p_project_id;
end;
$$;

revoke all on function public.delete_project_with_invoice(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.delete_project_with_invoice(uuid, boolean)
  to authenticated, service_role;

commit;
