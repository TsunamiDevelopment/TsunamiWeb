create or replace function public.set_admin_membership(p_target_user_id uuid, p_make_admin boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_admin_count bigint;
begin
  if not public.is_account_active() or not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_target_user_id is null or p_make_admin is null then
    raise exception 'A valid target and role are required' using errcode = '22023';
  end if;
  if p_target_user_id = (select auth.uid()) then
    raise exception 'Administrators cannot change their own role' using errcode = '42501';
  end if;
  lock table public.admin_users in exclusive mode;
  if p_make_admin then
    if not exists (
      select 1 from public.profiles p
      where p.id = p_target_user_id and p.disabled_at is null
    ) then
      raise exception 'Target account is unavailable' using errcode = '22023';
    end if;
    insert into public.admin_users (user_id)
    values (p_target_user_id)
    on conflict (user_id) do nothing;
  else
    select count(*) into current_admin_count from public.admin_users;
    if exists (select 1 from public.admin_users where user_id = p_target_user_id)
       and current_admin_count <= 1 then
      raise exception 'The final administrator cannot be removed' using errcode = '42501';
    end if;
    delete from public.admin_users where user_id = p_target_user_id;
  end if;
end;
$$;
revoke all on function public.set_admin_membership(uuid, boolean) from public, anon;
grant execute on function public.set_admin_membership(uuid, boolean) to authenticated;;
