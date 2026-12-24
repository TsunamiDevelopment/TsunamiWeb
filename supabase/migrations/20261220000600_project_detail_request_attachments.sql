alter table public.project_updates
  add column if not exists attachment_path text,
  add column if not exists attachment_name text;

update public.projects
set workflow_stage = case status
  when 'on_hold' then 'needs_details'
  when 'in_progress' then 'in_progress'
  when 'review' then 'review'
  when 'complete' then 'finished'
  else 'request_created'
end
where workflow_stage = 'request_created'
  and status <> 'planning';

insert into storage.buckets (id, name, public)
values ('project-attachments', 'project-attachments', false)
on conflict (id) do nothing;

drop policy if exists "Admins can upload project attachments" on storage.objects;
create policy "Admins can upload project attachments"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'project-attachments' and public.is_admin());

drop policy if exists "Project members can view project attachments" on storage.objects;
create policy "Project members can view project attachments"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'project-attachments'
    and exists (
      select 1
      from public.projects p
      where p.id::text = split_part(storage.objects.name, '/', 1)
        and (p.user_id = auth.uid() or public.is_admin())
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
    )
  );
