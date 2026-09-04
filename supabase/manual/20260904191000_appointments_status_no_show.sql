-- A UI grava Compareceu (`completed`) e Faltou (`no_show`).
-- O check `appointments_status_check` existia no banco e não estava no repo;
-- sem `no_show` o update estoura no atendimento.

alter table public.appointments
  drop constraint if exists appointments_status_check;

alter table public.appointments
  add constraint appointments_status_check
  check (status in (
    'scheduled',
    'confirmed',
    'in_progress',
    'completed',
    'cancelled',
    'no_show'
  ));

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260904191000_appointments_status_no_show.sql')
on conflict (filename) do nothing;
