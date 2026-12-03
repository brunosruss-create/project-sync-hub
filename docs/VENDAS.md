# Módulo de vendas

Etapa 1a: formas de pagamento, venda no balcão, pagamentos (entrada livre,
parcial, quitação, estorno), Pronto/Entregue e recibo em PDF.
Etapa 1b: orçamento (do chat, aba Serviços), PDF, link público `/o/<token>`,
envio na conversa, revisões e conversão em venda.
Próximas: 1c "pagou, agendou" na agenda e na IA, comprovante pela conversa,
aviso de "Pronto" no WhatsApp · 2 comissão, follow-up de orçamento, relatórios.

## Onde está

| Peça | Arquivo |
|---|---|
| Schema, totais (triggers), RLS, bucket privado | `supabase/manual/20261203013000_sales_module.sql` |
| Regras puras (papel, desconto, Pronto, número) | `src/lib/sales-policy.ts` (+ testes) |
| Server functions (toda escrita) | `src/lib/sales.functions.ts` |
| Ator, visibilidade, cliente na hora, número | `src/lib/sales.server.ts` |
| Recibo PDF (pdf-lib) | `src/lib/sale-receipt.server.ts` |
| Telas | `src/routes/_authenticated.sales.*`, `src/routes/_authenticated.settings.sales.tsx`, `src/features/sales/` |
| Orçamentos: schema | `supabase/manual/20261203030000_quotes.sql` |
| Orçamentos: servidor | `src/lib/quotes.functions.ts`, `src/lib/quotes.server.ts` |
| Botões no chat | `src/features/sales/chat-commerce.tsx` (aba Serviços da conversa) |
| Página pública / PDF público | `src/routes/o.$token.tsx`, `src/routes/api/public/quote-pdf.$token.ts` |

## Regras que não podem quebrar

- **Navegador só lê.** Não há policy de insert/update/delete em `sales`,
  `sale_items`, `sale_payments`, `sale_events`, `payment_methods`. Toda escrita
  passa pelas server fns, que filtram por `owner_user_id`.
- **Totais, pago, aguardando, saldo e situação de pagamento são do banco**
  (`sales_derive_totals`, `sales_recalc`). Nunca gravar esses campos à mão.
- **Visibilidade** = `is_sale_visible`: gestor vê tudo; atendente vê se é o
  vendedor, se o contato está atribuído a ele ou se é o profissional vinculado.
  `loadVisibleSale` repete o critério no servidor.
- **Entrada é livre.** O % padrão só sugere.
- **Pagamento nasce confirmado** (atendente é vendedor), exceto PIX quando
  `sales_pix_requires_manager` está ligado e quem registra não é gestor.
- **Pronto** só pelo profissional que executa (login vinculado) ou pelo gestor.
  O vendedor nunca marca o Pronto da própria venda (anti serviço fantasma).
  **Entregue** exige Pronto. Comissão (etapa 2) só libera com Pronto + Entregue
  e é calculada sobre o que foi pago.
- **Número** `VEN-xxxxx` aleatório de 5 dígitos, único por workspace: o cliente
  não deduz o volume de vendas.
- **Comprovantes** ficam no bucket privado `payment-proofs`
  (`<owner>/<sale>/<uuid>.ext`), com URL assinada de 2 minutos. O `chat-media`
  é público e não serve para isso.
- Forma de pagamento usada em algum pagamento é só desativada, nunca apagada.
- Recibo não é documento fiscal (o rodapé diz).

## Orçamentos

- Número `ORC-xxxxx` aleatório; **revisão** mantém o número (`revision` + 1).
- **Enviado não se edita**: editar um orçamento `sent`/`viewed` cria revisão
  nova com link novo; a anterior vira `superseded` e o link antigo avisa.
- **Não há "aprovar pelo link"**: o cliente paga para agendar e a equipe
  converte em venda (`convertQuoteToSale`), com os mesmos dados e, se quiser,
  já registrando o pagamento da entrada. Conversão tem trava: só um clique vale.
- **Envio**: WhatsApp por QR (Evolution) manda o PDF anexado (a Evolution busca
  em `/api/public/quote-pdf/<token>`) com a mensagem e o link; Cloud/IG/FB
  mandam a mensagem com o link.
- **Link público** (`/o/<token>`, token de 24 bytes): mostra primeiro nome,
  itens, valores, entrada e as formas de pagamento marcadas como "mostrar ao
  cliente" (PIX com chave). Sem telefone do cliente, nem na página nem no PDF
  público. "Visto" é marcado pelo navegador, não pela prévia do link.
- Vencido = `valid_until` antes de hoje no fuso do negócio (calculado na
  leitura, sem cron). Vencido não é enviado; edite e ajuste a validade.

## IA: modo coleta e "após pagamento"

- `profiles.ai_handoff_mode = 'collect'` (padrão do segmento Tapeçaria; liga em
  Agente IA → Fluxo): a IA faz poucas perguntas, sem insistir, e passa para
  "Aguardando humano" ao emitir `HANDOFF_JSON:{"summary":...}` ou ao atingir
  `ai_transfer_after_messages` mensagens seguidas da IA (24h, até uma pessoa
  da equipe responder). O resumo vira nota interna na conversa.
  Regras em `src/lib/ai-handoff.ts`; teste de ponta a ponta com Gemini simulado
  em `src/lib/__tests__/ai-handoff-flow.test.ts`.
- Fora do modo coleta, `ai_transfer_after_messages` continua sem efeito (de
  propósito: ligar para todos mudaria o atendimento de quem já usa).
- `sales_schedule_mode = 'after_payment'` (Vendas e pagamentos): a IA não
  agenda nem oferece horário, e nunca diz que um pagamento foi recebido.

## Categorias de serviço (todas as áreas)

Opcionais, em **Serviços → Categorias**. Cada uma tem nome, "o que entra nela" e o que fazer
quando o cliente pede algo da categoria que não está cadastrado:

- **Dizer que não consta / vai verificar** (padrão): catálogo fechado.
- **Sob medida: montar orçamento**: a IA trata como algo que o negócio faz, entende o básico,
  diz que vai montar o orçamento, pede para aguardar e marca `HANDOFF_JSON` (vira
  "Aguardando humano" com nota interna) — em qualquer modo da IA, não só no modo coleta.
  Nunca diz "é sob orçamento", nunca diz que vai passar para outra pessoa.

Prompt (`service-catalog.ts` + `service-categories.ts`):

- Com categorias, "quais serviços?" é respondido pelas categorias, não pela lista.
- Até 25 serviços o catálogo vai inteiro. Acima disso vão só os relevantes à conversa
  (até 15, por palavra do cliente × nome/descrição/categoria) e a IA é proibida de negar um
  serviço que não vê — diz que vai verificar e transfere.
- Sem categorias e catálogo pequeno: prompt idêntico ao anterior.
- Segmentos podem trazer sugestões (`ai_segments.suggested_categories`); a Tapeçaria traz
  Bancos, Consertos e reparos, Laterais e portas, Teto, Carpete e porta-malas, Personalização,
  todas "sob medida".
- Um trigger impede ligar serviço a categoria de outro workspace (o browser grava `services`
  direto, só com RLS).
