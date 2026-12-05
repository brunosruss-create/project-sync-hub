-- ============================================================
-- 20261205200000_lead_followup_assisted.sql
--
-- Follow-up assistido: quando a conversa tem atendente responsável, a IA não
-- manda o follow-up sozinha — ela escreve uma SUGESTÃO, o card vai para a
-- coluna Follow-up e o atendente usa (envia pelo chat) ou descarta.
--
-- A sugestão vive na própria sequência (uma ativa por contato). Escrita é do
-- servidor (service role); o cliente só lê (policy de select já existente).
-- Idempotente. Aplicar com: npm run migrations:apply
-- ============================================================

alter table public.lead_followup_sequences
  add column if not exists suggestion_text   text,
  add column if not exists suggestion_at     timestamptz,
  -- pending = esperando o atendente; sent = atendente mandou mensagem depois
  -- da sugestão; dismissed = atendente descartou.
  add column if not exists suggestion_status text;

alter table public.lead_followup_sequences
  drop constraint if exists lead_followup_suggestion_status_check;
alter table public.lead_followup_sequences
  add constraint lead_followup_suggestion_status_check
  check (suggestion_status is null or suggestion_status in ('pending', 'sent', 'dismissed'));

comment on column public.lead_followup_sequences.suggestion_text is
  'Follow-up assistido: mensagem sugerida pela IA para o atendente responsável enviar.';

insert into public.schema_manual_migrations (filename)
values ('20261205200000_lead_followup_assisted.sql')
on conflict (filename) do nothing;

notify pgrst, 'reload schema';

select 'lead_followup: colunas de sugestão (follow-up assistido)' as status;
