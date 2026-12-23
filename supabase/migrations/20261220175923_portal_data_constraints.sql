begin;
alter table public.profiles add constraint profiles_display_name_length check (char_length(display_name) <= 100), add constraint profiles_company_name_length check (char_length(company_name) <= 160);
alter table public.projects add constraint projects_description_length check (char_length(description) <= 1000), add constraint projects_name_nonblank check (char_length(btrim(name)) > 0);
alter table public.invoices add constraint invoices_description_length check (char_length(description) <= 1000), add constraint invoices_number_nonblank check (char_length(btrim(invoice_number)) > 0), add constraint invoices_amount_upper_bound check (amount_cents <= 1000000000);
commit;;
