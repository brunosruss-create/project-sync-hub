-- ============================================================
-- 20260907190000_lead_followup.sql
--
-- Follow-up / resgate de leads com IA. A IA persegue de forma cirúrgica só
-- leads com interesse real que sumiram (ghosted) ou não compareceram (no_show),
-- com número de tentativas e cadência configuráveis. Cobre QR, WhatsApp
-- Oficial, Instagram e Facebook (o envio resolve o canal em deliverCustomerMessage).
--
-- Reaproveita a fila public.message_jobs (novo job_type 'lead_followup') e o
-- padrão reativo do booking_reminder (enfileira quando o gatilho dispara, sem
-- varredura noturna). Idempotente. Aplicar com: npm run migrations:apply
-- ============================================================

-- ── 1) job_type na fila ─────────────────────────────────────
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
    'lead_followup'
  ));

comment on column public.message_jobs.job_type is
  'ai_reply | csat_send | scheduled_send | content_generation | render_composition | booking_reminder | lead_followup';

-- Sonda de "esfriou" (mode=probe): no máximo uma pendente por contato. Cada
-- nova resposta de saída reprograma (delete pending + insert), reiniciando o
-- relógio de silêncio. Attempts reais (mode=attempt) não entram neste índice.
create unique index if not exists message_jobs_followup_probe_pending_uidx
  on public.message_jobs (contact_id)
  where status = 'pending'
    and job_type = 'lead_followup'
    and (payload->>'mode') = 'probe';

-- ── 2) Prioridade no claim (proativo abaixo do atendimento ao vivo) ──
create or replace function public.claim_message_jobs(p_batch_size int default 5)
returns setof public.message_jobs
language plpgsql
security definer set search_path = public
as $$
begin
  return query
  update public.message_jobs
     set status = 'processing',
         locked_at = now(),
         attempts = attempts + 1
   where id in (
     select id from public.message_jobs
      where status = 'pending'
        and scheduled_at <= now()
      order by
        case job_type
          when 'ai_reply' then 0
          when 'booking_reminder' then 1
          when 'csat_send' then 2
          when 'lead_followup' then 3
          when 'scheduled_send' then 4
          when 'content_generation' then 5
          when 'render_composition' then 6
          else 7
        end,
        scheduled_at
      limit p_batch_size
      for update skip locked
   )
  returning *;
end;
$$;

-- ── 3) Estado da sequência de follow-up ─────────────────────
create table if not exists public.lead_followup_sequences (
  id              uuid primary key default gen_random_uuid(),
  owner_user_id   uuid not null references auth.users(id)     on delete cascade,
  contact_id      uuid not null references public.contacts(id) on delete cascade,
  -- Por que a sequência entrou: sumiu / faltou / (futuro) agendamento abandonado.
  trigger         text not null check (trigger in ('ghosted','no_show','abandoned_booking')),
  -- active = perseguindo; won = lead voltou; stopped = opt-out/manual; exhausted = esgotou as tentativas.
  status          text not null default 'active'
                  check (status in ('active','won','stopped','exhausted')),
  attempts_made   int not null default 0,
  max_attempts    int not null default 3,
  -- Classificação de intenção no momento do gatilho (snapshot, não muda depois).
  intent          text,
  angle           text,
  appointment_id  uuid,
  last_attempt_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.lead_followup_sequences is
  'Sequências de resgate de lead. Uma ativa por contato (índice único parcial). Escrita 100% pelo servidor (worker/service role); cliente só lê.';

-- Backstop de concorrência + regra de negócio: no máximo uma sequência ativa
-- por contato. A segunda tentativa de criar aborta no índice.
create unique index if not exists lead_followup_one_active_per_contact
  on public.lead_followup_sequences (contact_id)
  where status = 'active';

create index if not exists lead_followup_owner_status_idx
  on public.lead_followup_sequences (owner_user_id, status);

alter table public.lead_followup_sequences enable row level security;

-- Só LEITURA pelo cliente (inbox mostra o badge "Follow-up N/M"). Escrita é
-- servidor: worker e gatilhos usam service role (bypassa RLS).
drop policy if exists "ws members read lead followups" on public.lead_followup_sequences;
create policy "ws members read lead followups"
  on public.lead_followup_sequences for select to authenticated
  using (owner_user_id = public.get_my_workspace_owner());

-- ── 4) Config por workspace (nasce desligado: mensagem proativa) ──
alter table public.profiles
  add column if not exists followup_enabled          boolean not null default false,
  add column if not exists followup_max_attempts     integer not null default 3,
  add column if not exists followup_ghost_hours       integer not null default 4,
  add column if not exists followup_no_show_hours     integer not null default 4,
  add column if not exists followup_on_ghost          boolean not null default true,
  add column if not exists followup_on_no_show        boolean not null default true,
  add column if not exists followup_respect_ai_hours  boolean not null default true,
  -- Intervalos (horas) ENTRE tentativas consecutivas: [gap p/ tentativa 2, gap p/ 3, ...].
  add column if not exists followup_intervals_hours   jsonb not null default '[24, 72, 168, 336]'::jsonb,
  add column if not exists followup_optout_keywords   text[] not null default
    array['pare','parar','nao quero','não quero','stop','descadastrar','sair','me deixe','não perturbe','nao perturbe']::text[];

alter table public.profiles drop constraint if exists profiles_followup_max_attempts_check;
alter table public.profiles
  add constraint profiles_followup_max_attempts_check
  check (followup_max_attempts between 1 and 5);

alter table public.profiles drop constraint if exists profiles_followup_ghost_hours_check;
alter table public.profiles
  add constraint profiles_followup_ghost_hours_check
  check (followup_ghost_hours between 1 and 336);

alter table public.profiles drop constraint if exists profiles_followup_no_show_hours_check;
alter table public.profiles
  add constraint profiles_followup_no_show_hours_check
  check (followup_no_show_hours between 1 and 336);

comment on column public.profiles.followup_enabled is
  'Resgate de lead com IA. Nasce desligado (mensagem proativa e não solicitada).';

insert into public.schema_manual_migrations (filename)
values ('20260907190000_lead_followup.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';

select 'lead_followup: job_type + tabela + config' as status;
