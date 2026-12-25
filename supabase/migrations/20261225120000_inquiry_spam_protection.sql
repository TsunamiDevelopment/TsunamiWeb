begin;

alter table public.inquiries
  add column if not exists submitted_at timestamptz not null default now(),
  add column if not exists source_ip_hash text not null default '',
  add column if not exists duplicate_hash text not null default '',
  add column if not exists is_suspicious boolean not null default false,
  add column if not exists spam_score integer not null default 0,
  add column if not exists spam_signals jsonb not null default '[]'::jsonb;

create index if not exists inquiries_duplicate_hash_idx on public.inquiries(duplicate_hash, submitted_at desc);
create index if not exists inquiries_suspicious_idx on public.inquiries(is_suspicious, submitted_at desc);
create index if not exists inquiries_source_ip_hash_idx on public.inquiries(source_ip_hash, submitted_at desc);

create table if not exists public.inquiry_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.inquiry_rate_limits enable row level security;
revoke all on public.inquiry_rate_limits from anon, authenticated;

create or replace function public.consume_inquiry_rate_limit(
  p_rate_key text,
  p_window_seconds integer,
  p_max_attempts integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  current_row public.inquiry_rate_limits%rowtype;
begin
  insert into public.inquiry_rate_limits (rate_key, window_started_at, attempts, updated_at)
  values (p_rate_key, now(), 1, now())
  on conflict (rate_key) do update
    set window_started_at = case
          when public.inquiry_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
            then now()
          else public.inquiry_rate_limits.window_started_at
        end,
        attempts = case
          when public.inquiry_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds)
            then 1
          else public.inquiry_rate_limits.attempts + 1
        end,
        updated_at = now()
  returning * into current_row;

  return current_row.attempts <= p_max_attempts;
end;
$$;

revoke all on function public.consume_inquiry_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_inquiry_rate_limit(text, integer, integer) to service_role;

commit;
