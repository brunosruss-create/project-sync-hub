-- Idioma da secretária no WhatsApp (independente do painel).
-- Default = ui_locale na criação; workspaces atuais copiam o painel.
-- Aplicar com: npm run migrations:apply

alter table public.profiles
  add column if not exists chat_locale text;

update public.profiles
set chat_locale = coalesce(nullif(ui_locale, ''), 'pt')
where chat_locale is null;

alter table public.profiles
  alter column chat_locale set default 'pt';

alter table public.profiles
  alter column chat_locale set not null;

alter table public.profiles drop constraint if exists profiles_chat_locale_check;
alter table public.profiles
  add constraint profiles_chat_locale_check check (chat_locale in ('pt', 'en', 'es'));

comment on column public.profiles.chat_locale is
  'Idioma da secretária no WhatsApp (avisos, CSAT, lembretes). Independente de ui_locale. pt|en|es.';

insert into public.schema_manual_migrations (filename)
values ('20260916140000_profiles_chat_locale.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
