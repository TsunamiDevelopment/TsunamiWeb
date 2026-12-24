begin;

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 160),
  email text not null check (char_length(btrim(email)) between 3 and 254),
  business_name text not null default '' check (char_length(business_name) <= 160),
  service text not null default '' check (char_length(service) <= 160),
  description text not null check (char_length(btrim(description)) between 10 and 4000),
  budget text not null default '' check (char_length(budget) <= 80),
  status text not null default 'new' check (status in ('new', 'contacted', 'in_discussion', 'accepted', 'declined')),
  internal_notes text not null default '' check (char_length(internal_notes) <= 5000),
  response_message text not null default '' check (char_length(response_message) <= 4000),
  invited_at timestamptz,
  converted_at timestamptz,
  project_id uuid references public.projects(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inquiries_status_created_at_idx on public.inquiries(status, created_at desc);
create index if not exists inquiries_email_idx on public.inquiries(lower(email));
create index if not exists inquiries_user_id_idx on public.inquiries(user_id);

alter table public.account_invitations add column if not exists inquiry_id uuid references public.inquiries(id) on delete set null;
create index if not exists account_invitations_inquiry_id_idx on public.account_invitations(inquiry_id);

alter table public.inquiries enable row level security;
revoke all on public.inquiries from anon, authenticated;
grant insert on public.inquiries to anon, authenticated;
grant select on public.inquiries to authenticated;

create policy inquiries_public_insert on public.inquiries
  for insert to anon, authenticated
  with check (user_id is null and status = 'new');

create policy inquiries_customer_select on public.inquiries
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy inquiries_admin_select on public.inquiries
  for select to authenticated
  using ((select public.is_admin()));

commit;
