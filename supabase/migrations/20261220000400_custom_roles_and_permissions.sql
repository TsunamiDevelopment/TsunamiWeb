begin;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission text not null,
  primary key (role_id, permission)
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create index if not exists user_roles_user_id_idx on public.user_roles(user_id);
create index if not exists role_permissions_role_id_idx on public.role_permissions(role_id);

alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
revoke all on public.roles, public.role_permissions, public.user_roles from anon, authenticated;
grant select on public.roles, public.role_permissions, public.user_roles to service_role;
grant insert, update, delete on public.roles, public.role_permissions, public.user_roles to service_role;

create or replace function public.has_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_account_active() and (
    public.is_admin() or exists (
      select 1
      from public.user_roles ur
      join public.role_permissions rp on rp.role_id = ur.role_id
      where ur.user_id = (select auth.uid())
        and rp.permission = required_permission
    )
  );
$$;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

insert into public.roles (name, description)
values
  ('Web Design', 'Manage project details and status.'),
  ('Hosting', 'Manage hosting-related project work and customer details.')
on conflict (name) do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values ('workspace.view'), ('projects.view'), ('projects.create'), ('projects.edit'), ('customers.view')) as p(permission)
where r.name = 'Web Design'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values ('workspace.view'), ('projects.view'), ('projects.edit'), ('customers.view')) as p(permission)
where r.name = 'Hosting'
on conflict do nothing;

drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin on public.profiles for select to authenticated
using (public.is_account_active() and (id = (select auth.uid()) or public.has_permission('customers.view')));
drop policy if exists profiles_update_self_or_admin on public.profiles;
create policy profiles_update_self_or_admin on public.profiles for update to authenticated
using (public.is_account_active() and (id = (select auth.uid()) or public.has_permission('customers.edit')))
with check (public.is_account_active() and (id = (select auth.uid()) or public.has_permission('customers.edit')));

drop policy if exists projects_select_self_or_admin on public.projects;
create policy projects_select_self_or_admin on public.projects for select to authenticated
using (public.is_account_active() and (user_id = (select auth.uid()) or public.has_permission('projects.view')));
drop policy if exists projects_insert_admin_only on public.projects;
create policy projects_insert_admin_only on public.projects for insert to authenticated
with check (public.is_account_active() and public.has_permission('projects.create'));
drop policy if exists projects_update_admin_only on public.projects;
create policy projects_update_admin_only on public.projects for update to authenticated
using (public.is_account_active() and public.has_permission('projects.edit'))
with check (public.is_account_active() and public.has_permission('projects.edit'));
drop policy if exists projects_delete_admin_only on public.projects;
create policy projects_delete_admin_only on public.projects for delete to authenticated
using (public.is_account_active() and public.has_permission('projects.delete'));

drop policy if exists invoices_select_self_or_admin on public.invoices;
create policy invoices_select_self_or_admin on public.invoices for select to authenticated
using (public.is_account_active() and (user_id = (select auth.uid()) or public.has_permission('invoices.view')));
drop policy if exists invoices_insert_admin_only on public.invoices;
create policy invoices_insert_admin_only on public.invoices for insert to authenticated
with check (public.is_account_active() and public.has_permission('invoices.create'));
drop policy if exists invoices_update_admin_only on public.invoices;
create policy invoices_update_admin_only on public.invoices for update to authenticated
using (public.is_account_active() and public.has_permission('invoices.edit'))
with check (public.is_account_active() and public.has_permission('invoices.edit'));
drop policy if exists invoices_delete_admin_only on public.invoices;
create policy invoices_delete_admin_only on public.invoices for delete to authenticated
using (public.is_account_active() and public.has_permission('invoices.delete'));

commit;
