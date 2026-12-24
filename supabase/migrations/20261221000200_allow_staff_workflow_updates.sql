begin;

drop policy if exists "Staff can record workflow updates" on public.project_updates;
create policy "Staff can record workflow updates"
  on public.project_updates for insert
  to authenticated
  with check (
    update_type = 'workflow'
    and actor_user_id = (select auth.uid())
    and public.has_permission('projects.edit')
  );

commit;
