-- Import limitado das últimas conversas depois do QR (Evolution findChats).
-- job_type novo na fila do worker. contact_id fica nulo (não é por contato).
-- Aplicar com: npm run migrations:apply

alter table public.message_jobs drop constraint if exists message_jobs_job_type_check;
alter table public.message_jobs
  add constraint message_jobs_job_type_check
  check (job_type in (
    'ai_reply',
    'csat_send',
    'scheduled_send',
    'content_generation',
    'render_composition',
    'booking_reminder',
    'lead_followup',
    'qr_history_import'
  ));

comment on column public.message_jobs.job_type is
  'ai_reply | csat_send | scheduled_send | content_generation | render_composition | booking_reminder | lead_followup | qr_history_import';

create unique index if not exists message_jobs_qr_history_pending_uidx
  on public.message_jobs (workspace_owner_id)
  where status = 'pending'
    and job_type = 'qr_history_import';

insert into public.schema_manual_migrations (filename)
values ('20260907223000_qr_history_import.sql')
on conflict (filename) do nothing;
