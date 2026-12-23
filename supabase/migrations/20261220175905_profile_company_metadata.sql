create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, company_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    coalesce(new.raw_user_meta_data ->> 'company_name', ''),
    new.email
  )
  on conflict (id) do update set email = excluded.email, updated_at = now();
  return new;
end;
$$;;
