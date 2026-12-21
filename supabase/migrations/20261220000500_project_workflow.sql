alter table public.projects
  add column if not exists workflow_stage text not null default 'request_created',
  add column if not exists approval_status text not null default 'pending',
  add column if not exists assigned_team text;

create table if not exists public.project_updates (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  update_type text not null default 'status_update',
  title text not null,
  message text not null default '',
  attachment_path text,
  attachment_name text,
  created_at timestamptz not null default now()
);

create index if not exists project_updates_project_id_created_at_idx
  on public.project_updates(project_id, created_at desc);

alter table public.project_updates enable row level security;
revoke all on public.project_updates from anon, authenticated;
grant select, insert on public.project_updates to authenticated;

drop policy if exists "Customers can view their project updates" on public.project_updates;
create policy "Customers can view their project updates"
  on public.project_updates for select
  to authenticated
  using (
    exists (
      select 1
      from public.projects p
      where p.id = project_updates.project_id
        and (p.user_id = auth.uid() or public.is_admin())
    )
  );

drop policy if exists "Admins can add project updates" on public.project_updates;
create policy "Admins can add project updates"
  on public.project_updates for insert
  to authenticated
  with check (public.is_admin());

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
