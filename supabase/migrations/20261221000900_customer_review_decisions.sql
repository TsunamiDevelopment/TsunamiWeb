alter table public.projects
  add column if not exists review_attachment_path text,
  add column if not exists review_attachment_name text,
  add column if not exists customer_review_status text not null default 'pending',
  add column if not exists customer_review_reason text;

alter table public.projects
  drop constraint if exists projects_customer_review_status_check;

alter table public.projects
  add constraint projects_customer_review_status_check
  check (customer_review_status in ('pending', 'approved', 'declined'));

alter table public.projects
  add constraint projects_review_attachment_zip_check
  check (review_attachment_name is null or lower(review_attachment_name) like '%.zip');

alter table public.projects
  add constraint projects_customer_review_reason_check
  check (
    customer_review_status <> 'declined'
    or length(trim(coalesce(customer_review_reason, ''))) > 0
  );
