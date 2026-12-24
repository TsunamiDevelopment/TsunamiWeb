begin;

grant usage on schema public to service_role;
grant all on table public.project_stage_notifications to service_role;

commit;
