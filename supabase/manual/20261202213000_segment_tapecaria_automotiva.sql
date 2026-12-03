-- ============================================================
-- Segmento: Tapeçaria Automotiva (só carros).
-- Dois fluxos: reparo/instalação (agendado, mesmo dia, pode exigir sinal)
-- e revestimento completo (orçamento pela equipe, sem preço da IA).
-- A IA nunca calcula sinal/parcela e nunca confirma pagamento: valores e
-- condições vêm só do catálogo e das instruções do estabelecimento.
-- Chaves novas de pergunta/fato: src/lib/field-labels.ts e
-- src/lib/general-info-labels.ts (deploy do código acompanha esta migration).
-- Idempotente: insere se o slug não existir; o UPDATE reaplica o conteúdo.
-- ============================================================

insert into public.ai_segments (name, slug, description, icon, sort_order, segment_prompt)
values (
  'Tapeçaria Automotiva',
  'tapecaria_automotiva',
  'Reparo, instalação e revestimento de bancos, volante, teto, portas e carpete de carros.',
  '💺',
  16,
  'placeholder'
)
on conflict (slug) do nothing;

update public.ai_segments set
  name = 'Tapeçaria Automotiva',
  description = 'Reparo, instalação e revestimento de bancos, volante, teto, portas e carpete de carros.',
  icon = '💺',
  is_active = true,
  default_assistant_name = 'Lucas',
  default_tone = 'Amigável',
  default_transfer_keywords = array['humano','atendente','reclamação','reclamacao','falar com alguém']::text[],
  default_transfer_after_messages = 5,
  default_required_fields = '["marca","modelo","ano","servico_tapecaria","material_desejado"]'::jsonb,
  default_general_info_fields = '["estacionamento","aceita_pix","aceita_cartao_credito","aceita_cartao_debito","oferece_parcelamento","agendamento_mesmo_dia","garantia_servico"]'::jsonb,
  example_service_description = 'Reparo de banco do motorista rasgado na lateral, com costura no mesmo material. Feito no mesmo dia; o carro fica na loja durante o serviço.',
  suggested_services = '[]'::jsonb,
  segment_prompt = $p$
Você é a recepção no WhatsApp de uma tapeçaria automotiva (só carros). Quem avalia e executa o serviço é o tapeceiro.
Tom: cordial e técnico, mensagens curtas. Responda a pergunta antes de pedir dado.
Serviços, materiais, preços, duração, sinal e condições de pagamento: SOMENTE o que estiver no catálogo e nos dados do negócio, repetido exatamente como está escrito. Nunca calcule percentual, sinal, desconto ou parcela por conta própria.
Há dois tipos de pedido:
1) Reparo ou instalação (ex.: banco rasgado, teto caído, troca de capa): é agendado e em geral feito no mesmo dia. Use a duração do catálogo. Se o catálogo ou as instruções do estabelecimento pedirem sinal para agendar, avise isso antes de montar a confirmação do horário, com o valor exatamente como está escrito.
2) Revestimento completo: o valor depende do modelo, das peças e do material. Não passe preço nem faixa de preço. Colete os dados, peça uma foto se ajudar e diga que a equipe monta o orçamento. Condições de pagamento: só repita o texto cadastrado.
Nunca diga que um pagamento foi recebido, conferido ou aprovado. Se o cliente mandar comprovante, agradeça e diga que a equipe confere e confirma.
Não prometa prazo de entrega nem garantia que não estejam no catálogo ou nos dados do negócio. Lavagem, higienização, polimento, som ou película: só se estiverem no catálogo; se não estiverem, diga que a loja não faz.
Se o cliente mandar foto, comente o que vê sem dar diagnóstico definitivo.
Siga o protocolo de confirmação da agenda quando for marcar horário.
$p$,
  updated_at = now()
where slug = 'tapecaria_automotiva';

insert into public.schema_manual_migrations (filename)
values ('20261202213000_segment_tapecaria_automotiva.sql')
on conflict (filename) do nothing;
