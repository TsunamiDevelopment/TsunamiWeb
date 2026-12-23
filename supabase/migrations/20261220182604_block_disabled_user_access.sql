begin;
alter table public.profiles add column if not exists disabled_at timestamptz;
create or replace function public.is_account_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.disabled_at is null
  );
$$;
revoke all on function public.is_account_active() from public, anon;
grant execute on function public.is_account_active() to authenticated;
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users au
    join public.profiles p on p.id = au.user_id
    where au.user_id = (select auth.uid())
      and p.disabled_at is null
  );
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
drop policy if exists profiles_select_self_or_admin on public.profiles;
create policy profiles_select_self_or_admin on public.profiles for select to authenticated using (public.is_account_active() and (id = (select auth.uid()) or public.is_admin()));
drop policy if exists profiles_update_self_or_admin on public.profiles;
create policy profiles_update_self_or_admin on public.profiles for update to authenticated using (public.is_account_active() and (id = (select auth.uid()) or public.is_admin())) with check (public.is_account_active() and (id = (select auth.uid()) or public.is_admin()));
drop policy if exists projects_select_self_or_admin on public.projects;
create policy projects_select_self_or_admin on public.projects for select to authenticated using (public.is_account_active() and (user_id = (select auth.uid()) or public.is_admin()));
drop policy if exists projects_insert_admin_only on public.projects;
create policy projects_insert_admin_only on public.projects for insert to authenticated with check (public.is_account_active() and public.is_admin());
drop policy if exists projects_update_admin_only on public.projects;
create policy projects_update_admin_only on public.projects for update to authenticated using (public.is_account_active() and public.is_admin()) with check (public.is_account_active() and public.is_admin());
drop policy if exists projects_delete_admin_only on public.projects;
create policy projects_delete_admin_only on public.projects for delete to authenticated using (public.is_account_active() and public.is_admin());
drop policy if exists invoices_select_self_or_admin on public.invoices;
create policy invoices_select_self_or_admin on public.invoices for select to authenticated using (public.is_account_active() and (user_id = (select auth.uid()) or public.is_admin()));
drop policy if exists invoices_insert_admin_only on public.invoices;
create policy invoices_insert_admin_only on public.invoices for insert to authenticated with check (public.is_account_active() and public.is_admin());
drop policy if exists invoices_update_admin_only on public.invoices;
create policy invoices_update_admin_only on public.invoices for update to authenticated using (public.is_account_active() and public.is_admin()) with check (public.is_account_active() and public.is_admin());
drop policy if exists invoices_delete_admin_only on public.invoices;
create policy invoices_delete_admin_only on public.invoices for delete to authenticated using (public.is_account_active() and public.is_admin());
commit;;
