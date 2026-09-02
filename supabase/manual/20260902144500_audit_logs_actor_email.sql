-- audit_logs em produção não tinha actor_email; o pedido de suporte gravava nela.

alter table public.audit_logs
  add column if not exists actor_email text;

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20260902144500_audit_logs_actor_email.sql')
on conflict (filename) do nothing;
