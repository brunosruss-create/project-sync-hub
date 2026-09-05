-- Modelos nativos (lembrete, CSAT, confirmação) enviados à Meta no WhatsApp Oficial.
-- 1 linha por workspace + tipo de mensagem. O worker lê com service role.

create table if not exists public.whatsapp_cloud_native_templates (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references auth.users(id) on delete cascade not null,
  message_key text not null check (message_key in (
    'booking_confirmed',
    'booking_rescheduled',
    'booking_cancelled',
    'booking_reminder',
    'csat_survey'
  )),
  template_name text not null,
  language text not null default 'pt_BR',
  status text not null default 'not_sent' check (status in (
    'not_sent',
    'pending',
    'approved',
    'rejected',
    'paused'
  )),
  source_text text not null default '',
  param_keys text[] not null default '{}',
  rejection_reason text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique (owner_user_id, message_key)
);

create index if not exists whatsapp_cloud_native_templates_owner_idx
  on public.whatsapp_cloud_native_templates (owner_user_id);

create index if not exists whatsapp_cloud_native_templates_name_idx
  on public.whatsapp_cloud_native_templates (template_name);

alter table public.whatsapp_cloud_native_templates enable row level security;

drop policy if exists "ws members read native wa templates" on public.whatsapp_cloud_native_templates;
drop policy if exists "owner manages native wa templates insert" on public.whatsapp_cloud_native_templates;
drop policy if exists "owner manages native wa templates update" on public.whatsapp_cloud_native_templates;
drop policy if exists "owner manages native wa templates delete" on public.whatsapp_cloud_native_templates;

create policy "ws members read native wa templates"
  on public.whatsapp_cloud_native_templates for select to authenticated
  using (owner_user_id = public.get_my_workspace_owner());
create policy "owner manages native wa templates insert"
  on public.whatsapp_cloud_native_templates for insert to authenticated
  with check (owner_user_id = auth.uid());
create policy "owner manages native wa templates update"
  on public.whatsapp_cloud_native_templates for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());
create policy "owner manages native wa templates delete"
  on public.whatsapp_cloud_native_templates for delete to authenticated
  using (owner_user_id = auth.uid());

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260907120000_whatsapp_cloud_native_templates.sql')
on conflict (filename) do nothing;
