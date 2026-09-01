-- Marca da plataforma (logo/fonte) no Super Admin. Bucket público só leitura;
-- upload só via service role (server fn).

insert into storage.buckets (id, name, public)
values ('platform-brand', 'platform-brand', true)
on conflict (id) do nothing;

drop policy if exists "public read platform-brand" on storage.objects;
create policy "public read platform-brand"
  on storage.objects for select to public
  using (bucket_id = 'platform-brand');

insert into public.global_settings (key, value, description) values
  ('brand_logo_url', '', 'URL pública do logo completo (ícone + nome)'),
  ('brand_mark_url', '', 'URL pública do ícone quadrado (menu recolhido)'),
  ('brand_font_url', '', 'URL pública da fonte da marca (.woff2/.ttf)')
on conflict (key) do nothing;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000005_platform_brand.sql')
on conflict (filename) do nothing;
