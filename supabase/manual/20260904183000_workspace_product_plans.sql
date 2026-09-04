-- Planos de produto (Começar / Recepção / Operação).
-- capabilities passam a ser cache derivado do plano; default = Começar.

alter table public.profiles
  add column if not exists conversation_quota_exceeded_at timestamptz;

alter table public.profiles
  alter column plan set default 'comecar';

update public.profiles
set plan = 'comecar'
where plan is null
   or plan not in ('comecar', 'recepcao', 'operacao');

alter table public.profiles
  alter column capabilities set default '{
    "chat_whatsapp_qr": true,
    "chat_whatsapp_cloud": true,
    "chat_instagram": false,
    "chat_messenger": false,
    "publish_social": false,
    "comment_to_dm": false,
    "departments": false,
    "rotation": false,
    "meta_templates": false
  }'::jsonb;

create or replace function public.count_monthly_conversations(p_owner uuid, p_from timestamptz)
returns integer
language sql
stable
as $$
  select count(distinct contact_id)::integer
  from public.messages
  where owner_user_id = p_owner
    and direction = 'inbound'
    and coalesce(is_internal, false) = false
    and created_at >= p_from;
$$;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260904183000_workspace_product_plans.sql')
on conflict (filename) do nothing;
