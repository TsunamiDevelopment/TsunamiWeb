begin;
create table if not exists public.admin_account_events (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  target_user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('role_assigned','role_removed','email_manually_approved','account_disabled','account_enabled','account_deleted')),
  status text not null default 'started' check (status in ('started','succeeded','failed')),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists admin_account_events_created_at_idx on public.admin_account_events (created_at desc);
create index if not exists admin_account_events_target_user_id_idx on public.admin_account_events (target_user_id);
alter table public.admin_account_events enable row level security;
revoke all on public.admin_account_events from anon, authenticated;
grant select, insert, update on public.admin_account_events to service_role;
commit;;
