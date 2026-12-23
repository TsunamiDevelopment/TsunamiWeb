begin;

alter table public.projects
  drop constraint if exists projects_review_attachment_zip_check;

alter table public.projects
  drop constraint if exists projects_customer_review_status_check;

alter table public.projects
  add constraint projects_customer_review_status_check
  check (customer_review_status in ('pending', 'approved', 'declined', 'needs_details'));

alter table public.projects
  drop constraint if exists projects_customer_review_reason_check;

alter table public.projects
  add constraint projects_customer_review_reason_check
  check (
    customer_review_status not in ('declined', 'needs_details')
    or length(trim(coalesce(customer_review_reason, ''))) > 0
  );

create table if not exists public.project_review_submissions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  revision integer not null check (revision > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'declined', 'needs_details', 'superseded')),
  submitted_by uuid not null references auth.users(id) on delete restrict,
  submitted_at timestamptz not null default now(),
  decision_by uuid references auth.users(id) on delete set null,
  decision_notes text,
  decided_at timestamptz,
  admin_response text,
  admin_response_by uuid references auth.users(id) on delete set null,
  admin_responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, revision)
);

create unique index if not exists project_review_submissions_one_pending_idx
  on public.project_review_submissions(project_id)
  where status = 'pending';

create index if not exists project_review_submissions_project_submitted_idx
  on public.project_review_submissions(project_id, submitted_at desc);

create table if not exists public.project_review_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.project_review_submissions(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null check (char_length(original_filename) between 1 and 255),
  mime_type text not null check (mime_type in ('image/jpeg', 'video/mp4')),
  byte_size bigint not null check (byte_size > 0),
  display_order integer not null check (display_order >= 0),
  created_at timestamptz not null default now(),
  unique (submission_id, display_order)
);

create index if not exists project_review_files_submission_order_idx
  on public.project_review_files(submission_id, display_order);

alter table public.project_updates
  add column if not exists review_submission_id uuid
  references public.project_review_submissions(id) on delete set null;

alter table public.project_review_submissions enable row level security;
alter table public.project_review_files enable row level security;

revoke all on public.project_review_submissions, public.project_review_files from anon;
grant select on public.project_review_submissions, public.project_review_files to authenticated;
grant all on public.project_review_submissions, public.project_review_files to service_role;

drop policy if exists project_review_submissions_select_owner_or_staff
  on public.project_review_submissions;
create policy project_review_submissions_select_owner_or_staff
  on public.project_review_submissions for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = project_review_submissions.project_id
        and (p.user_id = (select auth.uid()) or public.has_permission('projects.view'))
    )
  );

drop policy if exists project_review_files_select_owner_or_staff
  on public.project_review_files;
create policy project_review_files_select_owner_or_staff
  on public.project_review_files for select to authenticated
  using (
    exists (
      select 1
      from public.project_review_submissions s
      join public.projects p on p.id = s.project_id
      where s.id = project_review_files.submission_id
        and (p.user_id = (select auth.uid()) or public.has_permission('projects.view'))
    )
  );

create or replace function public.record_project_review_decision(
  p_submission_id uuid,
  p_decision text,
  p_notes text,
  p_decision_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_submission public.project_review_submissions%rowtype;
  v_project public.projects%rowtype;
begin
  if p_decision not in ('approved', 'declined', 'needs_details')
    or (p_decision in ('declined', 'needs_details') and length(trim(coalesce(p_notes, ''))) = 0)
    or length(coalesce(p_notes, '')) > 2000
  then
    raise exception 'Invalid review decision';
  end if;

  select s.* into v_submission
  from public.project_review_submissions s
  where s.id = p_submission_id
  for update;
  if not found then raise exception 'Review submission not found'; end if;

  select p.* into v_project
  from public.projects p
  where p.id = v_submission.project_id
  for update;
  if not found or v_project.user_id <> p_decision_by then
    raise exception 'You do not have access to this review submission';
  end if;
  if lower(coalesce(v_project.status, '')) = 'complete'
    or lower(coalesce(v_project.workflow_stage, '')) = 'finished'
  then
    raise exception 'Communication is closed because this project is complete';
  end if;
  if v_submission.status <> 'pending' then
    raise exception 'This review submission has already been answered';
  end if;

  update public.project_review_submissions
  set status = p_decision,
      decision_by = p_decision_by,
      decision_notes = nullif(trim(coalesce(p_notes, '')), ''),
      decided_at = now()
  where id = p_submission_id;

  update public.projects
  set customer_review_status = p_decision,
      customer_review_reason = nullif(trim(coalesce(p_notes, '')), ''),
      updated_at = now()
  where id = v_project.id;

  insert into public.project_updates (
    project_id, review_submission_id, actor_user_id, update_type, title, message
  ) values (
    v_project.id,
    p_submission_id,
    p_decision_by,
    'customer_review_response',
    case p_decision
      when 'approved' then 'Customer approved review submission'
      when 'needs_details' then 'Customer requested more details'
      else 'Customer denied review submission'
    end,
    case
      when length(trim(coalesce(p_notes, ''))) > 0 then trim(p_notes)
      when p_decision = 'approved' then 'The customer approved the submitted materials.'
      else ''
    end
  );

  return p_submission_id;
end;
$$;

revoke all on function public.record_project_review_decision(uuid, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.record_project_review_decision(uuid, text, text, uuid)
  to service_role;

create or replace function public.record_project_review_admin_response(
  p_submission_id uuid,
  p_message text,
  p_admin_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_submission public.project_review_submissions%rowtype;
  v_project public.projects%rowtype;
begin
  if length(trim(coalesce(p_message, ''))) = 0 or length(p_message) > 2000 then
    raise exception 'Invalid administrator response';
  end if;

  select s.* into v_submission
  from public.project_review_submissions s
  where s.id = p_submission_id
  for update;
  if not found then raise exception 'Review submission not found'; end if;
  if v_submission.status <> 'needs_details' then
    raise exception 'This submission is not waiting for an administrator response';
  end if;

  select p.* into v_project
  from public.projects p
  where p.id = v_submission.project_id
  for update;
  if not found then raise exception 'Project not found'; end if;
  if lower(coalesce(v_project.status, '')) = 'complete'
    or lower(coalesce(v_project.workflow_stage, '')) = 'finished'
  then
    raise exception 'Communication is closed because this project is complete';
  end if;

  update public.project_review_submissions
  set status = 'pending',
      admin_response = trim(p_message),
      admin_response_by = p_admin_id,
      admin_responded_at = now()
  where id = p_submission_id;

  update public.projects
  set customer_review_status = 'pending',
      customer_review_reason = null,
      updated_at = now()
  where id = v_project.id;

  insert into public.project_updates (
    project_id, review_submission_id, actor_user_id, update_type, title, message
  ) values (
    v_project.id,
    p_submission_id,
    p_admin_id,
    'review_admin_response',
    'Administrator responded to review questions',
    trim(p_message)
  );

  return p_submission_id;
end;
$$;

revoke all on function public.record_project_review_admin_response(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.record_project_review_admin_response(uuid, text, uuid)
  to service_role;

commit;
