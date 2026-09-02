-- Automações account-wide / story / Facebook (Zernio).

alter table public.social_comment_automations
  drop constraint if exists social_comment_automations_post_or_platform;

alter table public.social_comment_automations
  drop constraint if exists social_comment_automations_platform_check;

alter table public.social_comment_automations
  add column if not exists trigger text not null default 'comment';

alter table public.social_comment_automations
  add column if not exists also_match_in_dms boolean not null default false;

alter table public.social_comment_automations
  add constraint social_comment_automations_trigger_check
  check (trigger in ('comment', 'story_reply'));

alter table public.social_comment_automations
  add constraint social_comment_automations_platform_check
  check (platform in ('instagram', 'facebook'));

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901234500_comment_automation_zernio_fields.sql')
on conflict (filename) do nothing;
