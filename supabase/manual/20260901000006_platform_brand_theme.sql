-- Variantes de marca para tema claro e escuro.

insert into public.global_settings (key, value, description) values
  ('brand_logo_dark_url', '', 'URL do logo completo no tema escuro'),
  ('brand_mark_dark_url', '', 'URL do ícone quadrado no tema escuro')
on conflict (key) do nothing;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000006_platform_brand_theme.sql')
on conflict (filename) do nothing;
