-- Flags de plano por workspace (JSON em profiles). Default tudo ligado.
-- Downgrade futuro só esconde UI; não desconecta a account na Zernio.

alter table public.profiles
  add column if not exists capabilities jsonb not null default '{
    "chat_instagram": true,
    "chat_messenger": true,
    "chat_whatsapp_cloud": true,
    "publish_social": true,
    "comment_to_dm": true
  }'::jsonb;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000001_workspace_capabilities.sql')
on conflict (filename) do nothing;
