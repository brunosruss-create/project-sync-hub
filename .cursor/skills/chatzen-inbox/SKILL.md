---
name: chatzen-inbox
description: Inbox, contatos, Kanban e envio WhatsApp/Instagram/Facebook no ChatZen. Use when editing contacts, inbox, Evolution/Zernio webhooks, new-contact modal, assignment, or one-open-card identity.
---

# Inbox ChatZen

## Um card aberto por identidade

Antes de `insert` em `contacts`, chamar `findReusableContact` em `src/lib/find-open-contact.server.ts`.

- Aberto → reusa o card (aplica `identityReusePatch`).
- Resolvido/arquivado → reabre só se a política pedir (`shouldReopenKanban`).
- Não criar segundo aberto para o mesmo telefone / `conversation_id` / `external_participant_id`.

Pontos de entrada (já ligados):

- `src/routes/api/public/evolution.$instanceId.ts`
- `src/routes/api/public/zernio.ts`
- `src/lib/evolution-history.server.ts`
- `src/lib/inbox-contact.functions.ts` + `src/features/inbox/new-contact-modal.tsx`
- Super Admin arquiva duplicados: `archiveDuplicateOpenContacts` em `src/lib/super-admin-actions.functions.ts`

Não reimplementar o matching no webhook. Estender `find-open-contact.server.ts` e cobrir em `src/lib/__tests__/find-open-contact.test.ts`.

## Envio

`instance_name` começa com `zernio:` → Zernio (Cloud/IG/FB). Senão → Evolution (QR).

- Evolution: `src/lib/evolution.server.ts` / `evolution.functions.ts`
- Zernio chat: `src/lib/zernio.server.ts` (`sendZernioToContact`)
- Profile Zernio do workspace: `zapflow:{owner_user_id}` — **não mudar**, senão OAuth se solta.

## Isolamento

Webhook/worker usam `supabaseAdmin` (bypassa RLS). Toda query nova filtra `owner_user_id`. Browser fala com Supabase via JWT: não relaxar RLS.

## Mapeamento

Sem tipos gerados. Linha de `contacts` vive em `src/features/inbox/contact-row.ts` (ou o módulo único da entidade). Não espalhar `row.foo` solto nas telas.
