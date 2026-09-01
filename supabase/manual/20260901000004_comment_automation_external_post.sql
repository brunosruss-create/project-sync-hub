-- Comment-to-DM em post que não saiu pelo chatzen: post_id pode ser nulo
-- e a chave vira (owner, platform_post_id). Isola por workspace.

alter table public.social_comment_automations
  alter column post_id drop not null;

alter table public.social_comment_automations
  add column if not exists caption_preview text;

alter table public.social_comment_automations
  drop constraint if exists social_comment_automations_post_id_fkey;

alter table public.social_comment_automations
  add constraint social_comment_automations_post_id_fkey
  foreign key (post_id) references public.social_posts(id) on delete set null;

drop index if exists social_comment_automations_post_unique;

create unique index if not exists social_comment_automations_post_unique
  on public.social_comment_automations (post_id)
  where post_id is not null;

create unique index if not exists social_comment_automations_platform_post_unique
  on public.social_comment_automations (owner_user_id, platform_post_id)
  where platform_post_id is not null;

alter table public.social_comment_automations
  drop constraint if exists social_comment_automations_post_or_platform;

alter table public.social_comment_automations
  add constraint social_comment_automations_post_or_platform
  check (post_id is not null or platform_post_id is not null);

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000004_comment_automation_external_post.sql')
on conflict (filename) do nothing;
