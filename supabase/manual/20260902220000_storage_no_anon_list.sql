-- Buckets públicos servem GET por URL (/object/public/...). A policy SELECT
-- para `public` também deixava a chave anônima LISTAR o bucket (mídia de chat,
-- posts, marca). Upload/list no app usa JWT ou service role.

drop policy if exists "public read social-media" on storage.objects;
drop policy if exists "public read ai-content" on storage.objects;
drop policy if exists "public read platform-brand" on storage.objects;
drop policy if exists "public read chat-media" on storage.objects;

do $$
declare r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd = 'SELECT'
      and (
        'public' = any (roles)
        or 'anon' = any (roles)
      )
  loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260902220000_storage_no_anon_list.sql')
on conflict (filename) do nothing;
