---
name: chatzen-server
description: Server functions, webhooks e worker do ChatZen (createServerFn, supabaseAdmin, message_jobs). Use when adding API routes, server fns, jobs, or any code that talks to Supabase outside the browser.
---

# Server ChatZen

## Três runtimes

| Onde | Quem | RLS |
|---|---|---|
| Browser / `*.functions.ts` no cliente | anon + JWT | RLS é a única proteção |
| Webhook Vercel (`src/routes/api/`) | `supabaseAdmin` | **bypassa** — filtrar `owner_user_id` |
| Worker Railway `src/lib/job-worker.ts` | `supabaseAdmin` | idem |

Vercel **não** responde WhatsApp. Webhook valida, grava e enfileira `message_jobs`. Quem chama Gemini e envia é o worker. Mudança de IA/envio: precisa `git push` (Railway). Só UI: deploy Vercel.

## Onde colocar código

- `createServerFn` exportado para a UI → `*.functions.ts` (pode importar `*.server.ts`).
- Helper que usa `supabaseAdmin` → **só** `*.server.ts`. Nunca helper solto com admin em arquivo importado no cliente.
- Job novo: tipo em `JobType` no `job-worker.ts` + handler + (se precisar de schema) migration em `supabase/manual/`.

## Checklist de query admin

1. `.eq("owner_user_id", ownerId)` (ou o id do workspace dono) em **todo** select/update/insert novo.
2. Sem tipos gerados: mapear a linha num módulo da entidade, não `any` espalhado.
3. Segredo (`gemini_api_key`, `webhook_secret`, chaves Stripe): mascarar antes de voltar ao browser.

## Context7

Ao mexer em API de lib (TanStack Router/Start, React 19, Tailwind 4, Supabase JS), consultar Context7 em vez de chutar a API.
