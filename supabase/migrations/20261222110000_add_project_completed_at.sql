begin;

alter table public.projects
  add column if not exists completed_at timestamptz;

-- Recover the real completion event for projects completed by the existing
-- invoice/workflow automation. Projects without a recorded completion event
-- remain null rather than using updated_at as a misleading substitute.
update public.projects p
set completed_at = (
  select min(u.created_at)
  from public.project_updates u
  where u.project_id = p.id
    and u.update_type = 'workflow'
    and lower(u.title) = 'project finished'
)
where (
  lower(coalesce(p.status, '')) = 'complete'
  or lower(coalesce(p.workflow_stage, '')) = 'finished'
)
and p.completed_at is null
and exists (
  select 1
  from public.project_updates u
  where u.project_id = p.id
    and u.update_type = 'workflow'
    and lower(u.title) = 'project finished'
);

create or replace function public.set_project_completed_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.completed_at is null
    and (
      lower(coalesce(new.status, '')) = 'complete'
      or lower(coalesce(new.workflow_stage, '')) = 'finished'
    )
    and (
      tg_op = 'INSERT'
      or (
        lower(coalesce(old.status, '')) <> 'complete'
        and lower(coalesce(old.workflow_stage, '')) <> 'finished'
      )
    )
  then
    new.completed_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists set_project_completed_at on public.projects;

create trigger set_project_completed_at
  before insert or update of status, workflow_stage on public.projects
  for each row
  execute function public.set_project_completed_at();

commit;
