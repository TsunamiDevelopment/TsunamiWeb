begin;

create or replace function public.finish_project_after_paid_invoice()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if lower(coalesce(new.status, '')) = 'paid'
    and lower(coalesce(old.status, '')) <> 'paid'
    and new.project_id is not null
  then
    update public.projects
      set workflow_stage = 'finished',
          approval_status = 'approved',
          status = 'complete',
          updated_at = now()
      where id = new.project_id
        and (
          workflow_stage is distinct from 'finished'
          or approval_status is distinct from 'approved'
          or status is distinct from 'complete'
        );

    if found then
      insert into public.project_updates (
        project_id,
        update_type,
        title,
        message
      )
      values (
        new.project_id,
        'workflow',
        'Project finished',
        format(
          'Invoice %s was marked paid; the project was marked finished.',
          new.invoice_number
        )
      );
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists finish_project_after_paid_invoice
  on public.invoices;

create trigger finish_project_after_paid_invoice
  after update of status on public.invoices
  for each row
  execute function public.finish_project_after_paid_invoice();

with updated_projects as (
  update public.projects p
    set workflow_stage = 'finished',
        approval_status = 'approved',
        status = 'complete',
        updated_at = now()
    where exists (
      select 1
      from public.invoices i
      where i.project_id = p.id
        and lower(coalesce(i.status, '')) = 'paid'
    )
      and (
        p.workflow_stage is distinct from 'finished'
        or p.approval_status is distinct from 'approved'
        or p.status is distinct from 'complete'
      )
    returning p.id
)
insert into public.project_updates (
  project_id,
  update_type,
  title,
  message
)
select
  id,
  'workflow',
  'Project finished',
  'A linked invoice was already paid; the project was marked finished.'
from updated_projects;

commit;
