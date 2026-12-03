# Módulo de vendas

Etapa 1a no ar: formas de pagamento, venda no balcão, pagamentos (entrada livre,
parcial, quitação, estorno), Pronto/Entregue e recibo em PDF.
Próximas: 1b orçamento (template, PDF, link, WhatsApp, converter em venda) ·
1c "pagou, agendou" na agenda e na IA, comprovante pela conversa, aviso de
"Pronto" no WhatsApp · 2 comissão, follow-up de orçamento, relatórios.

## Onde está

| Peça | Arquivo |
|---|---|
| Schema, totais (triggers), RLS, bucket privado | `supabase/manual/20261203013000_sales_module.sql` |
| Regras puras (papel, desconto, Pronto, número) | `src/lib/sales-policy.ts` (+ testes) |
| Server functions (toda escrita) | `src/lib/sales.functions.ts` |
| Ator, visibilidade, cliente na hora, número | `src/lib/sales.server.ts` |
| Recibo PDF (pdf-lib) | `src/lib/sale-receipt.server.ts` |
| Telas | `src/routes/_authenticated.sales.*`, `src/routes/_authenticated.settings.sales.tsx`, `src/features/sales/` |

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
