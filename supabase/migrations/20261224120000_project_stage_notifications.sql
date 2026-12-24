begin;

create table if not exists public.project_stage_notifications (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  stage text not null,
  recipient_email text,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (project_id, stage)
);

create index if not exists project_stage_notifications_status_idx
  on public.project_stage_notifications(status, updated_at desc);

alter table public.project_stage_notifications enable row level security;
revoke all on public.project_stage_notifications from anon, authenticated;

commit;
