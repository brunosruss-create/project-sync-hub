-- Desconexão da Zernio por cobrança: quando o workspace fica em atraso
-- (past_due), agenda desconexão para +7 dias; se pagar antes, o job é
-- cancelado. job_type novo na fila. contact_id fica nulo (é por workspace).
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
    'qr_history_import',
    'billing_disconnect_zernio'
  ));

comment on column public.message_jobs.job_type is
  'ai_reply | csat_send | scheduled_send | content_generation | render_composition | booking_reminder | lead_followup | qr_history_import | billing_disconnect_zernio';

-- Um timer de tolerância por workspace: evita empilhar vários past_due.
create unique index if not exists message_jobs_billing_disconnect_pending_uidx
  on public.message_jobs (workspace_owner_id)
  where status = 'pending'
    and job_type = 'billing_disconnect_zernio';

insert into public.schema_manual_migrations (filename)
values ('20260908170500_billing_disconnect_zernio.sql')
on conflict (filename) do nothing;
