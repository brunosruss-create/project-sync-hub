-- Tickets de suporte in-app (cliente ChatZen → IA → Super Admin).
-- Distinto da impersonação (support_access_requests). Sem pgvector na v1:
-- busca full-text (tsvector) em support_kb. job_type support_ai_reply na fila.
-- Aplicar com: npm run migrations:apply

do $$ begin
  create type public.support_ticket_status as enum (
    'aberto',
    'em_atendimento_ia',
    'escalado',
    'em_atendimento_humano',
    'aguardando_usuario',
    'resolvido',
    'fechado',
    'reaberto'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.support_ticket_prioridade as enum (
    'baixa',
    'media',
    'alta',
    'urgente'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.support_ticket_categoria as enum (
    'bug',
    'duvida_uso',
    'cobranca',
    'integracao',
    'feature_request',
    'outro'
  );
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.support_ticket_autor_tipo as enum (
    'usuario',
    'ia',
    'agente',
    'sistema'
  );
exception when duplicate_object then null;
end $$;

create table if not exists public.support_tickets (
  id              uuid primary key default gen_random_uuid(),
  owner_user_id   uuid not null references auth.users(id) on delete cascade,
  opened_by       uuid references auth.users(id) on delete set null,
  subject         text not null,
  status          public.support_ticket_status not null default 'aberto',
  priority        public.support_ticket_prioridade not null default 'media',
  category        public.support_ticket_categoria not null default 'outro',
  assigned_to     uuid references auth.users(id) on delete set null,
  sla_deadline    timestamptz,
  ai_summary      text,
  ai_confidence   real,
  csat            smallint check (csat is null or csat between 1 and 5),
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

comment on table public.support_tickets is
  'Tickets de suporte do produto ChatZen. owner_user_id = workspace; opened_by = membro que abriu. Humanos da fila são Super Admin.';

create index if not exists support_tickets_owner_status_idx
  on public.support_tickets (owner_user_id, status);

create index if not exists support_tickets_assigned_idx
  on public.support_tickets (assigned_to);

create index if not exists support_tickets_sla_idx
  on public.support_tickets (status, sla_deadline);

create table if not exists public.support_ticket_messages (
  id           uuid primary key default gen_random_uuid(),
  ticket_id    uuid not null references public.support_tickets(id) on delete cascade,
  author_type  public.support_ticket_autor_tipo not null,
  author_id    uuid references auth.users(id) on delete set null,
  content      text not null,
  attachments  text[] not null default '{}',
  internal     boolean not null default false,
  created_at   timestamptz not null default now()
);

comment on table public.support_ticket_messages is
  'Timeline do ticket: usuario, ia, agente (Super Admin) e sistema. internal = nota invisível ao cliente.';

create index if not exists support_ticket_messages_ticket_idx
  on public.support_ticket_messages (ticket_id, created_at);

create table if not exists public.support_kb (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  content    text not null,
  category   public.support_ticket_categoria,
  source     text not null,
  is_active  boolean not null default true,
  search     tsvector generated always as (
    setweight(to_tsvector('portuguese', coalesce(title, '')), 'A')
    || setweight(to_tsvector('portuguese', coalesce(content, '')), 'B')
  ) stored,
  created_at timestamptz not null default now()
);

comment on table public.support_kb is
  'Base de conhecimento global do ChatZen (sem owner_user_id). Escrita só via service role / Super Admin.';

create index if not exists support_kb_search_idx
  on public.support_kb using gin (search);

create index if not exists support_kb_active_idx
  on public.support_kb (is_active, category);

create or replace function public.set_support_tickets_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists trg_support_tickets_updated_at on public.support_tickets;
create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.set_support_tickets_updated_at();

alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;
alter table public.support_kb enable row level security;

drop policy if exists "ws members read support tickets" on public.support_tickets;
drop policy if exists "ws members insert support tickets" on public.support_tickets;
drop policy if exists "ws members read support ticket messages" on public.support_ticket_messages;
drop policy if exists "ws members insert support ticket messages" on public.support_ticket_messages;
drop policy if exists "authenticated read support kb" on public.support_kb;

create policy "ws members read support tickets"
  on public.support_tickets for select to authenticated
  using (owner_user_id = public.get_my_workspace_owner());

create policy "ws members insert support tickets"
  on public.support_tickets for insert to authenticated
  with check (
    owner_user_id = public.get_my_workspace_owner()
    and (opened_by is null or opened_by = auth.uid())
  );

create policy "ws members read support ticket messages"
  on public.support_ticket_messages for select to authenticated
  using (
    internal = false
    and exists (
      select 1
      from public.support_tickets t
      where t.id = ticket_id
        and t.owner_user_id = public.get_my_workspace_owner()
    )
  );

create policy "ws members insert support ticket messages"
  on public.support_ticket_messages for insert to authenticated
  with check (
    author_type = 'usuario'
    and author_id = auth.uid()
    and internal = false
    and exists (
      select 1
      from public.support_tickets t
      where t.id = ticket_id
        and t.owner_user_id = public.get_my_workspace_owner()
    )
  );

-- KB é global (docs do produto). Sem policy de escrita: só service role.
create policy "authenticated read support kb"
  on public.support_kb for select to authenticated
  using (is_active = true);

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
    'billing_disconnect_zernio',
    'support_ai_reply'
  ));

comment on column public.message_jobs.job_type is
  'ai_reply | csat_send | scheduled_send | content_generation | render_composition | booking_reminder | lead_followup | qr_history_import | billing_disconnect_zernio | support_ai_reply';

insert into public.schema_manual_migrations (filename)
values ('20260911154500_support_tickets.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
