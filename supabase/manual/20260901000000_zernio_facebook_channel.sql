-- Messenger = Zernio platform facebook (Página). Mesma account serve
-- inbox e publicação. Rodar no SQL Editor (ver CLAUDE.md).

alter table public.zernio_accounts drop constraint if exists zernio_accounts_platform_check;
alter table public.zernio_accounts
  add constraint zernio_accounts_platform_check
  check (platform in ('whatsapp', 'instagram', 'facebook'));

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260901000000_zernio_facebook_channel.sql')
on conflict (filename) do nothing;
