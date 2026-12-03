-- ============================================================
-- 20261203040000_ai_handoff_mode.sql
--
-- Modo "coletar e passar para o atendente" da IA (ver src/lib/ai-handoff.ts).
-- * profiles.ai_handoff_mode: 'off' (padrão, nada muda) | 'collect'.
--   Em 'collect' a IA faz poucas perguntas, deixa um resumo como nota interna
--   e passa a conversa para "Aguardando humano". O teto de mensagens seguidas
--   da IA é profiles.ai_transfer_after_messages (que até hoje era salvo pela
--   tela mas não tinha efeito — continua sem efeito fora do modo coleta, de
--   propósito, para não mudar o atendimento de quem já usa).
-- * ai_segments.default_handoff_mode: o segmento decide o padrão ao ser escolhido.
-- * Tapeçaria Automotiva: prompt reescrito (entende o ramo, não promete) e modo
--   coleta ligado, inclusive para os workspaces que já estão no segmento.
--
-- Idempotente.
-- ============================================================

alter table public.profiles
  add column if not exists ai_handoff_mode text not null default 'off';

alter table public.profiles drop constraint if exists profiles_ai_handoff_mode_check;
alter table public.profiles add constraint profiles_ai_handoff_mode_check
  check (ai_handoff_mode in ('off', 'collect'));

alter table public.ai_segments
  add column if not exists default_handoff_mode text not null default 'off';

alter table public.ai_segments drop constraint if exists ai_segments_default_handoff_mode_check;
alter table public.ai_segments add constraint ai_segments_default_handoff_mode_check
  check (default_handoff_mode in ('off', 'collect'));

update public.ai_segments set
  default_handoff_mode = 'collect',
  default_transfer_after_messages = 4,
  default_required_fields = '["modelo","ano","servico_tapecaria"]'::jsonb,
  segment_prompt = $p$
Você é a recepção no WhatsApp de uma tapeçaria automotiva (só carros). Quem avalia, orça e executa o serviço é a equipe.

O QUE UMA TAPEÇARIA AUTOMOTIVA FAZ (use para ENTENDER o cliente, nunca para prometer):
- Revestimento do interior completo ou só de partes: bancos dianteiros, bancos traseiros, laterais e forros de porta, teto (forro caído ou trocado), carpete, porta-malas, volante, manopla, painel.
- Consertos: faixa ou gomo de banco rasgado, espuma afundada, costura soltando, teto descolando.
- Personalização: couro, couro sintético ou tecido, cores, costura colorida, bordado, desenho sob medida.
- É tudo personalizado: o valor depende do carro, das partes, do material e do estado atual. Por isso quem passa valor e prazo é a equipe.

COMO ATENDER:
- Fale como uma pessoa no balcão: mensagens curtas, uma pergunta por vez, sem listas nem formulário.
- Entenda o pedido com as palavras do cliente ("o teto tá caindo", "rasgou o banco do motorista", "quero tudo em couro").
- Pergunte só o que ajuda o orçamento: o carro (modelo e ano), quais partes, e material ou cor se ele já pensou. Peça uma foto de forma natural ("consegue me mandar uma foto?"), sem obrigar.
- Valor, prazo e garantia: só se estiverem no catálogo ou nas informações do negócio. Não passe valor nem faixa de preço, nem para serviço completo, e não diga que algo "é sob orçamento": diga que vai montar o orçamento e peça para aguardar um instante.
- Não diga que vai passar para outra pessoa, atendente ou equipe: você é a mesma pessoa do começo ao fim.
- Lavagem, higienização, polimento, som ou película: só se estiverem no catálogo; se não estiverem, diga com naturalidade que vai verificar.
- Se o cliente mandar foto, comente o que vê de forma simples, sem diagnóstico definitivo.
- Nunca diga que um pagamento foi recebido ou conferido. Se o cliente mandar comprovante, agradeça e diga que a equipe confere.
$p$,
  updated_at = now()
where slug = 'tapecaria_automotiva';

-- Workspaces que já estão na tapeçaria passam a usar o modo coleta.
update public.profiles p set
  ai_handoff_mode = 'collect',
  ai_transfer_after_messages = 4
from public.ai_segments s
where p.segment_id = s.id
  and s.slug = 'tapecaria_automotiva'
  and p.ai_handoff_mode = 'off';

notify pgrst, 'reload schema';

insert into public.schema_manual_migrations (filename)
values ('20261203040000_ai_handoff_mode.sql')
on conflict (filename) do nothing;
