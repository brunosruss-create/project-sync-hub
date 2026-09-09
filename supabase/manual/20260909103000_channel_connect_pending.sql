-- Blindagem da corrida do OAuth: quando o usuário inicia um "Conectar" canal
-- (WhatsApp Oficial / Instagram / Facebook / TikTok / YouTube), gravamos o
-- instante aqui. A reconciliação silenciosa da Zernio (que apaga contas órfãs
-- para parar a cobrança por dia) PULA o workspace enquanto houver um connect
-- recente — assim uma conta recém-criada na Zernio, com o callback OAuth ainda
-- pendente, nunca é apagada por engano.
-- Aplicar com: npm run migrations:apply

alter table public.profiles
  add column if not exists channel_connect_pending_at timestamptz;

comment on column public.profiles.channel_connect_pending_at is
  'Instante do último início de conexão de canal (OAuth). A reconciliação Zernio pula o workspace por CONNECT_GRACE minutos após esse carimbo, evitando apagar conta com callback pendente.';

insert into public.schema_manual_migrations (filename)
values ('20260909103000_channel_connect_pending.sql')
on conflict (filename) do nothing;
