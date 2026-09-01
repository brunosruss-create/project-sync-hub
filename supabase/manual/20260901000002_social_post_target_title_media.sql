-- Título separado (YouTube / carrossel TikTok) e metadados de mídia
-- (tipo/mime/duração) para não inferir foto vs vídeo só pela extensão da URL.

alter table public.social_post_targets
  add column if not exists title text,
  add column if not exists media_items jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000002_social_post_target_title_media.sql')
on conflict (filename) do nothing;
