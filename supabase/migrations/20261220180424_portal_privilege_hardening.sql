begin;
revoke update on public.profiles from authenticated;
grant update (display_name, company_name, updated_at) on public.profiles to authenticated;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
commit;;
