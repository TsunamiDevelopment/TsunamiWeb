begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  company_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '',
  status text not null default 'planning' check (status in ('planning', 'in_progress', 'review', 'complete', 'on_hold')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  invoice_number text not null unique check (char_length(invoice_number) between 1 and 40),
  description text not null default '',
  amount_cents integer not null check (amount_cents >= 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'overdue', 'cancelled')),
  due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index projects_user_id_idx on public.projects(user_id);
create index invoices_user_id_idx on public.invoices(user_id);
create index invoices_status_idx on public.invoices(status);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admin_users where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.projects enable row level security;
alter table public.invoices enable row level security;

revoke all on public.profiles, public.admin_users, public.projects, public.invoices from anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.projects, public.invoices to authenticated;

create policy profiles_select_self_or_admin on public.profiles
  for select to authenticated using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_update_self_or_admin on public.profiles
  for update to authenticated using (id = (select auth.uid()) or (select public.is_admin()))
  with check (id = (select auth.uid()) or (select public.is_admin()));

create policy admin_users_no_direct_access on public.admin_users
  for all to authenticated using (false) with check (false);

create policy projects_select_self_or_admin on public.projects
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy projects_insert_admin_only on public.projects
  for insert to authenticated with check ((select public.is_admin()));
create policy projects_update_admin_only on public.projects
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy projects_delete_admin_only on public.projects
  for delete to authenticated using ((select public.is_admin()));

create policy invoices_select_self_or_admin on public.invoices
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy invoices_insert_admin_only on public.invoices
  for insert to authenticated with check ((select public.is_admin()));
create policy invoices_update_admin_only on public.invoices
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy invoices_delete_admin_only on public.invoices
  for delete to authenticated using ((select public.is_admin()));

commit;;
