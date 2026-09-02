-- Lembrete de horário: job_type, molde/horas no profile, toggle no serviço.
-- Enfileirado no create/reagenda (não é varredura noturna).

alter table public.message_jobs drop constraint if exists message_jobs_job_type_check;
alter table public.message_jobs
  add constraint message_jobs_job_type_check
  check (job_type in (
    'ai_reply',
    'csat_send',
    'scheduled_send',
    'content_generation',
    'render_composition',
    'booking_reminder'
  ));

comment on column public.message_jobs.job_type is
  'ai_reply | csat_send | scheduled_send | content_generation | render_composition | booking_reminder';

-- Unique só em pending: reagenda apaga os pending e recria; jobs done/error ficam no histórico.
create unique index if not exists message_jobs_booking_reminder_pending_uidx
  on public.message_jobs ((payload->>'appointment_id'), (payload->>'slot'))
  where status = 'pending' and job_type = 'booking_reminder';

alter table public.services
  add column if not exists reminder_enabled boolean not null default true;

comment on column public.services.reminder_enabled is
  'Se false, este serviço não entra na fila de lembrete mesmo com o molde da empresa ligado.';

alter table public.profiles
  add column if not exists msg_booking_reminder_enabled boolean not null default false,
  add column if not exists msg_booking_reminder_text text,
  add column if not exists msg_booking_reminder_hours_1 integer not null default 24,
  add column if not exists msg_booking_reminder_hours_2 integer not null default 1,
  add column if not exists msg_booking_reminder_second_enabled boolean not null default true;

alter table public.profiles
  drop constraint if exists profiles_msg_booking_reminder_hours_1_check;
alter table public.profiles
  add constraint profiles_msg_booking_reminder_hours_1_check
  check (msg_booking_reminder_hours_1 between 1 and 168);

alter table public.profiles
  drop constraint if exists profiles_msg_booking_reminder_hours_2_check;
alter table public.profiles
  add constraint profiles_msg_booking_reminder_hours_2_check
  check (msg_booking_reminder_hours_2 between 1 and 168);

comment on column public.profiles.msg_booking_reminder_enabled is
  'Lembrete WhatsApp antes do horário. Nasce desligado (mensagem proativa).';

insert into public.schema_manual_migrations (filename)
values ('20260902160000_booking_reminder.sql')
on conflict (filename) do nothing;
