begin;

create table if not exists public.account_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  user_id uuid references auth.users(id) on delete cascade,
  invited_by uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'active', 'expired', 'failed')),
  display_name text not null default '',
  company_name text not null default '',
  invitation_message text not null default '',
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  last_error text
);

create index if not exists account_invitations_user_id_idx on public.account_invitations(user_id);
create index if not exists account_invitations_email_idx on public.account_invitations(lower(email));
create unique index if not exists account_invitations_one_pending_email_idx
  on public.account_invitations(lower(email)) where status = 'pending';

alter table public.account_invitations enable row level security;
revoke all on public.account_invitations from anon, authenticated;
grant select, insert, update, delete on public.account_invitations to service_role;

commit;
