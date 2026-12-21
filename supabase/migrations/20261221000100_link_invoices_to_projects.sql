begin;

alter table public.invoices
  add column if not exists project_id uuid
  references public.projects(id)
  on delete set null;

create index if not exists invoices_project_id_idx
  on public.invoices(project_id);

commit;
