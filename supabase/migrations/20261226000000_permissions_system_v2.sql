begin;

create table if not exists public.permissions (
  id text primary key,
  category text not null,
  label text not null,
  description text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.permissions enable row level security;
revoke all on public.permissions from anon, authenticated;
grant select on public.permissions to service_role;
grant insert, update, delete on public.permissions to service_role;

insert into public.permissions (id, category, label, description)
values
  ('workspace.view', 'Workspace', 'Open operations workspace', 'Open the Tsunami Operations workspace and its permitted sections.'),
  ('projects.view', 'Projects', 'View projects', 'View project records, customer project details, and project activity.'),
  ('projects.create', 'Projects', 'Create projects', 'Create a project for an existing customer.'),
  ('projects.edit', 'Projects', 'Edit projects', 'Edit project details and customer-facing project communication.'),
  ('projects.delete', 'Projects', 'Delete projects', 'Delete projects and their associated invoice records when selected.'),
  ('projects.assign', 'Projects', 'Assign project teams', 'Assign a project to a team role and manage its delivery owner.'),
  ('projects.workflow', 'Projects', 'Manage project workflow', 'Advance workflow stages, set target dates, and record workflow updates.'),
  ('projects.reviews', 'Projects', 'Manage project reviews', 'Review customer submissions and manage review responses and files.'),
  ('inquiries.view', 'Inquiries', 'View inquiries', 'View public customer inquiries and their spam-review metadata.'),
  ('inquiries.update', 'Inquiries', 'Update inquiries', 'Update inquiry status and private internal notes.'),
  ('inquiries.respond', 'Inquiries', 'Respond to inquiries', 'Save customer response drafts and send inquiry email responses.'),
  ('inquiries.invite', 'Inquiries', 'Invite inquiry customers', 'Invite an accepted inquiry customer into the portal.'),
  ('customers.view', 'Customers', 'View customers', 'View customer profiles and account status.'),
  ('customers.edit', 'Customers', 'Edit customers', 'Edit customer profile and company details.'),
  ('customers.invite', 'Customers', 'Invite customers', 'Create and send customer account invitations.'),
  ('customers.manage', 'Customers', 'Manage customer access', 'Disable, delete, and manage customer role access.'),
  ('invoices.view', 'Invoices', 'View invoices', 'View invoice records and payment status.'),
  ('invoices.create', 'Invoices', 'Create invoices', 'Create invoices for customers and projects.'),
  ('invoices.edit', 'Invoices', 'Edit invoices', 'Edit invoice details, status, and project assignment.'),
  ('invoices.delete', 'Invoices', 'Delete invoices', 'Delete invoices when the workflow permits it.'),
  ('payments.view', 'Payments', 'View payments', 'View payment sessions and recorded payment transactions.'),
  ('payments.manage', 'Payments', 'Manage payments', 'Create and manage payment links for invoices.'),
  ('accounts.view', 'Accounts', 'View accounts', 'View the account directory and account activity.'),
  ('accounts.manage', 'Accounts', 'Manage accounts and roles', 'Manage account access, invitations, roles, and permission assignments.')
on conflict (id) do update set
  category = excluded.category,
  label = excluded.label,
  description = excluded.description,
  active = true,
  updated_at = now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'role_permissions_permission_fkey'
      and conrelid = 'public.role_permissions'::regclass
  ) then
    alter table public.role_permissions
      add constraint role_permissions_permission_fkey
      foreign key (permission) references public.permissions(id);
  end if;
end;
$$;

create index if not exists permissions_category_idx on public.permissions(category, id);

create or replace function public.has_permission(required_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_account_active() and exists (
    select 1
    from public.permissions p
    where p.id = required_permission
      and p.active
      and (
        public.is_admin()
        or exists (
          select 1
          from public.user_roles ur
          join public.role_permissions rp on rp.role_id = ur.role_id
          where ur.user_id = (select auth.uid())
            and rp.permission = p.id
        )
      )
  );
$$;

create or replace function public.has_any_permission(required_permissions text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from unnest(required_permissions) requested(permission)
    where public.has_permission(requested.permission)
  );
$$;

revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;
revoke all on function public.has_any_permission(text[]) from public, anon;
grant execute on function public.has_any_permission(text[]) to authenticated;

insert into public.roles (name, description)
values
  ('Administrator', 'Full access to the Tsunami operations workspace.'),
  ('Owner', 'Elevated operational access across customers, projects, inquiries, billing, and accounts.'),
  ('Manager', 'Manage day-to-day customer, project, inquiry, and billing operations.'),
  ('Support', 'Support customers and respond to inquiries without destructive access.')
on conflict (name) do nothing;

-- Existing role identities and assignments are preserved. These grants only
-- add the capabilities each role needs for the current application.
insert into public.role_permissions (role_id, permission)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.name = 'Administrator'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values
  ('workspace.view'), ('projects.view'), ('projects.create'), ('projects.edit'), ('projects.delete'), ('projects.assign'), ('projects.workflow'), ('projects.reviews'),
  ('inquiries.view'), ('inquiries.update'), ('inquiries.respond'), ('inquiries.invite'),
  ('customers.view'), ('customers.edit'), ('customers.invite'), ('customers.manage'),
  ('invoices.view'), ('invoices.create'), ('invoices.edit'), ('invoices.delete'),
  ('payments.view'), ('payments.manage'), ('accounts.view'), ('accounts.manage')
) p(permission)
where r.name = 'Owner'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values
  ('workspace.view'), ('projects.view'), ('projects.create'), ('projects.edit'), ('projects.assign'), ('projects.workflow'), ('projects.reviews'),
  ('inquiries.view'), ('inquiries.update'), ('inquiries.respond'), ('inquiries.invite'),
  ('customers.view'), ('customers.edit'), ('customers.invite'),
  ('invoices.view'), ('invoices.create'), ('invoices.edit'), ('payments.view'), ('payments.manage'), ('accounts.view')
) p(permission)
where r.name = 'Manager'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values
  ('workspace.view'), ('projects.view'), ('inquiries.view'), ('inquiries.update'), ('inquiries.respond'),
  ('customers.view'), ('invoices.view'), ('payments.view')
) p(permission)
where r.name = 'Support'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values
  ('inquiries.view'), ('inquiries.update'), ('inquiries.respond'), ('inquiries.invite'),
  ('projects.view'), ('projects.edit'), ('projects.assign'), ('projects.workflow'), ('projects.reviews'),
  ('customers.view'), ('customers.edit'), ('invoices.view'), ('payments.view')
) p(permission)
where r.name = 'Web Design'
on conflict do nothing;

insert into public.role_permissions (role_id, permission)
select r.id, p.permission
from public.roles r
cross join (values
  ('inquiries.view'), ('inquiries.respond'), ('projects.view'), ('projects.edit'), ('projects.workflow'),
  ('customers.view'), ('invoices.view'), ('payments.view')
) p(permission)
where r.name = 'Hosting'
on conflict do nothing;

-- Reapply the RLS policies that were originally admin-only so direct
-- authenticated Supabase calls enforce the same permission model as APIs.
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

drop policy if exists "Customers can view their project updates" on public.project_updates;
create policy "Customers can view their project updates" on public.project_updates for select to authenticated
using (exists (select 1 from public.projects p where p.id = project_updates.project_id and (p.user_id = auth.uid() or public.has_permission('projects.view'))));
drop policy if exists "Admins can add project updates" on public.project_updates;
create policy "Admins can add project updates" on public.project_updates for insert to authenticated
with check (public.has_permission('projects.edit') or public.has_permission('projects.workflow'));
drop policy if exists "Staff can record workflow updates" on public.project_updates;
create policy "Staff can record workflow updates" on public.project_updates for insert to authenticated
with check (update_type = 'workflow' and actor_user_id = (select auth.uid()) and public.has_permission('projects.workflow'));

drop policy if exists "Admins can upload project attachments" on storage.objects;
create policy "Admins can upload project attachments" on storage.objects for insert to authenticated
with check (bucket_id = 'project-attachments' and (public.has_permission('projects.edit') or public.has_permission('projects.reviews')));
drop policy if exists "Project members can view project attachments" on storage.objects;
create policy "Project members can view project attachments" on storage.objects for select to authenticated
using (bucket_id = 'project-attachments' and exists (select 1 from public.projects p where p.id::text = split_part(storage.objects.name, '/', 1) and (p.user_id = auth.uid() or public.has_permission('projects.view'))));

drop policy if exists invoice_payment_sessions_select_owner_or_staff on public.invoice_payment_sessions;
create policy invoice_payment_sessions_select_owner_or_staff on public.invoice_payment_sessions for select to authenticated
using (public.is_account_active() and exists (select 1 from public.invoices i where i.id = invoice_payment_sessions.invoice_id and (i.user_id = (select auth.uid()) or public.has_permission('payments.view'))));
drop policy if exists invoice_payments_select_owner_or_staff on public.invoice_payments;
create policy invoice_payments_select_owner_or_staff on public.invoice_payments for select to authenticated
using (public.is_account_active() and exists (select 1 from public.invoices i where i.id = invoice_payments.invoice_id and (i.user_id = (select auth.uid()) or public.has_permission('payments.view'))));

commit;
