---
name: chatzen-billing
description: Stripe, garantia de 7 dias, cancelamento no painel e desconexão Zernio no ChatZen. Use when changing plans, checkout, webhooks Stripe, refunds, past_due grace, or Zernio disconnect on cancel/nonpay.
---

# Billing ChatZen

## Onde mexer

| Peça | Arquivo |
|---|---|
| Webhook Stripe | `src/routes/api/public/stripe.ts` |
| Aplicar status no perfil | `src/lib/stripe.server.ts` (`applySubscriptionToProfile`, `applyCanceledSubscription`) |
| Cancelar no painel | `cancelOwnSubscription` → `src/lib/stripe.functions.ts` + UI em `src/routes/_authenticated.settings.plano.index.tsx` |
| Janela de 7 dias | `src/lib/stripe-guarantee.ts` |
| Ação Zernio por status | `src/lib/billing-enforcement.ts` |
| Soltar contas Zernio | `disconnectAllZernioForWorkspace` em `src/lib/zernio-account-sync.server.ts` |
| Job +7 dias (atraso) | `billing_disconnect_zernio` em `src/lib/job-worker.ts` |
| Caps do plano | `src/lib/workspace-capabilities.server.ts` / `workspace-plan.functions.ts` |

## Regras de produto (não reinventar)

- **Cancelou nos 7 dias** (painel): estorna 1ª mensalidade, cancela Stripe agora, `enforceZernioForBillingState(..., "canceled")` → Zernio cai na hora.
- **Cancelou depois dos 7 dias**: `cancel_at_period_end`. Zernio **fica** até o fim do ciclo; webhook `deleted`/`canceled` é que solta.
- **`past_due`**: agenda job +7 dias. Se pagar, o job some. Se continuar atrasado, worker desconecta. Relê o status no momento do job (`shouldDisconnectOnGraceRun`).
- **`unpaid` / `incomplete_expired`**: desconecta na hora.
- **`active` / `trialing` / `comped`**: cancela job de grace; não solta Zernio.
- Evolution/QR **não** entra em `disconnectAllZernioForWorkspace` (não custa Zernio).
- Reassinou: canais oficiais **não** voltam sozinhos — usuário reconecta em Conexões (OAuth).

## Testes

`src/lib/__tests__/stripe-guarantee.test.ts`, `billing-enforcement.test.ts`, `zernio-disconnect-billing.test.ts`.

Mudança de regra de status → atualizar a função pura **e** o teste, não só o webhook.
