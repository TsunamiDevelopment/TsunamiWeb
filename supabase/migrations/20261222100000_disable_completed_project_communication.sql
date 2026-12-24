begin;

create or replace function public.prevent_completed_project_communication()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_is_complete boolean;
begin
  select (
    lower(coalesce(status, '')) = 'complete'
    or lower(coalesce(workflow_stage, '')) = 'finished'
  )
  into v_is_complete
  from public.projects
  where id = new.project_id;

  if coalesce(v_is_complete, false)
    and new.update_type in (
      'admin_message',
      'client_response',
      'details_requested',
      'customer_review_response'
    )
  then
    raise exception 'Communication is closed because this project is complete';
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_completed_project_communication
  on public.project_updates;

create trigger prevent_completed_project_communication
  before insert on public.project_updates
  for each row
  execute function public.prevent_completed_project_communication();

drop policy if exists "Admins can add project updates" on public.project_updates;
create policy "Admins can add project updates"
  on public.project_updates for insert
  to authenticated
  with check (
    public.is_admin()
    and not (
      update_type in (
        'admin_message',
        'client_response',
        'details_requested',
        'customer_review_response'
      )
      and exists (
        select 1
        from public.projects p
        where p.id = project_updates.project_id
          and (
            lower(coalesce(p.status, '')) = 'complete'
            or lower(coalesce(p.workflow_stage, '')) = 'finished'
          )
      )
    )
  );

drop policy if exists "Customers can respond to project messages" on public.project_updates;
create policy "Customers can respond to project messages"
  on public.project_updates for insert
  to authenticated
  with check (
    update_type = 'client_response'
    and exists (
      select 1
      from public.projects p
      where p.id = project_updates.project_id
        and p.user_id = auth.uid()
        and lower(coalesce(p.status, '')) <> 'complete'
        and lower(coalesce(p.workflow_stage, '')) <> 'finished'
    )
  );

drop policy if exists "Customers can upload project response files" on storage.objects;
create policy "Customers can upload project response files"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'project-attachments'
    and exists (
      select 1
      from public.projects p
      where p.id::text = split_part(storage.objects.name, '/', 1)
        and p.user_id = auth.uid()
        and lower(coalesce(p.status, '')) <> 'complete'
        and lower(coalesce(p.workflow_stage, '')) <> 'finished'
    )
  );

drop policy if exists "Admins can upload project attachments" on storage.objects;
create policy "Admins can upload project attachments"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'project-attachments'
    and public.is_admin()
    and exists (
      select 1
      from public.projects p
      where p.id::text = split_part(storage.objects.name, '/', 1)
        and lower(coalesce(p.status, '')) <> 'complete'
        and lower(coalesce(p.workflow_stage, '')) <> 'finished'
    )
  );

commit;
