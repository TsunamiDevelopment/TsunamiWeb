begin;
alter table public.profiles add column email text;
update public.profiles p set email = u.email from auth.users u where u.id = p.id;
create unique index profiles_email_unique_idx on public.profiles (lower(email)) where email is not null;
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''), new.email)
  on conflict (id) do update set email = excluded.email, updated_at = now();
  return new;
end;
$$;
commit;;
