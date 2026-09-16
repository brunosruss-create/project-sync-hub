-- Idioma do painel (PT/EN/ES). Default pt: workspaces atuais não mudam.
-- Aplicar com: npm run migrations:apply

alter table public.profiles
  add column if not exists ui_locale text not null default 'pt';

alter table public.profiles drop constraint if exists profiles_ui_locale_check;
alter table public.profiles
  add constraint profiles_ui_locale_check check (ui_locale in ('pt', 'en', 'es'));

comment on column public.profiles.ui_locale is
  'Idioma do painel do workspace (dono). Membros herdam. pt|en|es.';

insert into public.schema_manual_migrations (filename)
values ('20260916120000_profiles_ui_locale.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';
