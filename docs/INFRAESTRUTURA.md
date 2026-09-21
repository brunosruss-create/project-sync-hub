# Infraestrutura do chatzen — Runbook

Documento de operação. Explica **onde tudo roda**, **quais variáveis existem** e
**como recriar/religar** cada peça. Não contém segredos (só os nomes das
variáveis e onde encontrá-las).

> ⚠️ Este runbook existe porque a infra do Evolution (Railway) já caiu uma vez
> por falta de pagamento e **não havia nenhuma documentação** de como recriá-la.
> Mantenha este arquivo atualizado.

---

## Visão geral

```
WhatsApp ⇄ Evolution API (Railway) ──webhook──▶ chatzen (Vercel) ──enfileira──▶ message_jobs (Supabase)
                                                                                      │
                                                                                      ▼
                                                        Worker de fila (Railway) ──▶ Gemini (IA)
                                                                 │                     │
                                                                 └──── resposta ───────┘
                                                                       (via Evolution)
```

> ⚠️ **O Vercel NÃO responde o WhatsApp.** O webhook lá só valida, persiste e
> **enfileira** em `message_jobs`. Quem monta o prompt, chama o Gemini e envia a
> resposta é o **worker no Railway**. Consequência prática: `vercel deploy` **não
> muda o comportamento da IA no WhatsApp** — só a UI. Ver seção 2.1.

| Peça | Onde roda | Papel | Pode cair sem derrubar o resto? |
|---|---|---|---|
| **App chatzen** | Vercel (`hello-tenant-base.vercel.app`) | Frontend + SSR + webhook receiver (só enfileira) | Se cair, mensagens param de entrar na fila |
| **Worker de fila** | Railway (`npm run worker` → `src/lib/job-worker.ts`) | Consome `message_jobs`, chama Gemini, responde | **Se cair ou ficar desatualizado, a IA não responde (ou responde com código velho)** |
| **Evolution API** | Railway (projeto `aware-love`) | Conexão persistente com o WhatsApp | **Ponto único de falha** do WhatsApp |
| **Supabase** | Supabase Cloud (`xrezmnaspkctuidehqqi`) | Banco, Auth (Google + senha), Storage (`chat-media`) | Se cair, o app inteiro para |
| **Gemini** | Google | Cérebro do atendente de IA | Se cair, IA não responde (resto funciona) |

---

## 1. Evolution API (Railway) — o coração do WhatsApp

**Projeto Railway:** `aware-love` — contém 3 serviços que sobem juntos:
- **Evolution** (a API em si, imagem oficial `evolution-api`, hoje v2.3.7)
- **Postgres** (guarda as sessões Baileys / pareamento do WhatsApp)
- **Redis** (cache de sessão)

### Variáveis do serviço Evolution (aba Variables → "Raw Editor" mostra tudo)
As que importam pra integração com o chatzen:

| Variável (Railway) | Papel | Espelho no chatzen |
|---|---|---|
| `SERVER_URL` | URL pública da Evolution (ex.: `https://aware-love-production.up.railway.app`) | `EVOLUTION_API_URL` |
| `AUTHENTICATION_API_KEY` | Chave de acesso à API | `EVOLUTION_API_KEY` |
| `DATABASE_ENABLED` / `DATABASE_PROVIDER` | Liga o Postgres pra persistir dados | — |
| `DATABASE_SAVE_DATA_*` | O que persistir (chats, contatos, instância, mensagens) | — |
| `QRCODE_LIMIT`, `QRCODE_COLOR` | Config do QR de pareamento | — |
| `CONFIG_SESSION_PHONE_VERSION` | Versão do WhatsApp Web que o Baileys anuncia | — |
| `WEBHOOK_GLOBAL_ENABLED` | Webhook global (o app registra webhook por instância mesmo assim) | — |
| `LANGUAGE`, `LOG_LEVEL`, `SERVER_PORT`, `DEL_INSTANCE` | Operacionais | — |

> **REGRA DE OURO:** `EVOLUTION_API_KEY` (no chatzen) e `AUTHENTICATION_API_KEY`
> (no Railway) precisam ser **idênticos byte-a-byte**. O código já avisa quando
> não batem ("Forbidden"). Um espaço ou aspas a mais quebra a autenticação.

### Se o Railway cair por falta de pagamento
1. Pagar a fatura no billing do Railway.
2. Os 3 serviços costumam voltar a "Active" sozinhos (o Railway não apaga volumes).
3. Se algum ficar "Crashed"/"Sleeping" → botão **Redeploy** naquele serviço.
4. Testar saúde: `curl https://<SERVER_URL>/` deve responder
   `{"status":200,"message":"Welcome to the Evolution API..."}`.

### Se o projeto Railway for PERDIDO (recriar do zero)
Não há IaC — recriação é manual:
1. Novo projeto no Railway → adicionar **Postgres** e **Redis** (templates prontos).
2. Novo serviço a partir da imagem Docker **`atendai/evolution-api`** (ou a oficial
   `evoapicloud/evolution-api`) na versão desejada.
3. Setar as variáveis da tabela acima. `SERVER_URL` = o domínio público que o
   Railway gerar pro serviço Evolution. `DATABASE_*` apontando pro Postgres do projeto.
4. Copiar o novo `SERVER_URL` + `AUTHENTICATION_API_KEY` para as env vars do chatzen
   (ver seção 2). Redeploy do chatzen.
5. Cada usuário reconecta o WhatsApp (Configurações → WhatsApp → Reconectar → QR novo).
   A linha em `whatsapp_instances` no Supabase é reaproveitada — não precisa mexer no banco.

---

## 2.1 Worker de fila (Railway) — quem realmente responde a IA

- **Roda:** `npm run worker` → `tsx src/lib/job-worker.ts` (config em `railway.json`,
  builder NIXPACKS). Fica no mesmo Railway da Evolution.
- **Faz:** puxa jobs de `message_jobs` (Supabase), chama `processMessageJob`
  (`src/lib/message-processing.server.ts`) → `runAiResponse`
  (`src/lib/ai-respond.server.ts`) → Gemini → envia a resposta via Evolution.
  Chamadas Gemini no processo são limitadas a 18 ao mesmo tempo (semáforo);
  digitação/envio não ocupam essa vaga. Até ~40 jobs podem estar em voo.
  Cota por workspace: 25 chamadas de IA / minuto no banco (`try_consume_ai_rate`).

- **Réplicas:** pode haver **2+ instâncias só deste serviço** (`npm run worker`),
  **depois** da RPC de cota no banco. O claim usa `FOR UPDATE SKIP LOCKED`.
  **Nunca** coloque `numReplicas` no `railway.json` deste repo (pode cair no
  serviço errado). **Nunca** replica a Evolution (conexão WhatsApp parte ao meio).
  No painel Railway: réplicas **apenas** no serviço cujo start command é
  `npm run worker`. O serviço da Evolution API (`aware-love` / imagem Evolution)
  permanece **1**. Conferir fila: `GET /api/internal/queue-health`.

> 🔴 **ARMADILHA (custou horas de debug em 2026-07-26):** o worker builda a partir do
> **GitHub**, não do seu disco. Se você commitar local e não der `git push`, o worker
> continua rodando código antigo — indefinidamente. O `vercel deploy` **não conserta**,
> porque o Vercel não responde o WhatsApp (só enfileira).
>
> Sintoma clássico: você implementa uma capacidade nova da IA (ex.: enviar fotos),
> testa a UI, está tudo lá — mas no WhatsApp a IA jura que não sabe fazer aquilo.
> Foi exatamente isso: `origin/main` estava **8 commits atrás**, antes até do commit
> que criou a feature de fotos.
>
> **Regra:** toda mudança que afeta o comportamento da IA (`ai-respond.server.ts`,
> `booking-confirmation.server.ts`, `message-processing.server.ts`, prompt, políticas
> por serviço) só vale em produção depois de **`git push origin main`**.
>
> **Como conferir se falta push:** `git log origin/main..HEAD --oneline` — se voltar
> qualquer linha, o worker está desatualizado.

---

## 2. App chatzen (Vercel)

- **Projeto Vercel:** `hello-tenant-base` (`prj_0SbyAR3P5YXgOzkTvbF4gkWizcMP`).
- **Repo:** `github.com/brunosruss-create/project-sync-hub` (branch `main`).
- **Framework:** TanStack Start + Nitro (preset nativo `vercel`, SSR real).
- **Build:** `npm run build` → `.vercel/output/functions/__server.func/` (a Vercel roda isso).

> ⚠️ O deploy automático via `git push` **não está ligado** (a vinculação
> GitHub↔Vercel não foi concluída). Deploys hoje são via CLI:
> `vercel build --prod && vercel deploy --prebuilt --prod`.
> Pra ligar auto-deploy: painel Vercel → Settings → Git → conectar o repo.

> 🔴 **INCIDENTE (2026-07-25):** `SUPABASE_URL`/`VITE_SUPABASE_URL` (e possivelmente
> outras) estão marcadas como tipo **"Sensitive"** na Vercel — esse tipo nunca pode
> ser lido de volta (nem dashboard, nem `vercel env pull`, nem API). Um `vercel build
> --prod` (build LOCAL) faz `env pull` e recebe o placeholder literal `"[SENSITIVE]"`
> no lugar do valor real, que é embutido no bundle → produção inteira quebra com
> `Error: Invalid supabaseUrl`.
> **Use sempre `vercel deploy --prod` (sem `--prebuilt`, sem build local)** — isso faz
> a Vercel buildar no servidor dela, onde as vars "Sensitive" são injetadas
> normalmente. É mais lento (build remoto) mas não quebra.
> Alternativa permanente: mudar o tipo das vars de "Sensitive" para "Encrypted" no
> dashboard (Settings → Environment Variables) — aí o build local volta a funcionar.
> Se produção cair com esse erro: `vercel ls hello-tenant-base` → `vercel promote
> <deployment-anterior-que-funcionava>` restaura na hora.

> 🔴 **INCIDENTE (2026-07-25 — root cause diferente do anterior, mesmo sintoma):**
> Erro no console `Error: supabaseKey is required` em `evolution.functions-*.js`,
> app inteiro quebrando com "Something went wrong!". **Não era env var da Vercel**
> (confirmado: `VITE_SUPABASE_PUBLISHABLE_KEY` presente, tipo Encrypted, valor OK).
> Causa real: o commit `447f006` extraiu `sendMediaToContact` como função solta
> (fora de `createServerFn().handler()`) em `src/lib/evolution.functions.ts` —
> arquivo importado tanto por código de servidor quanto por componentes de
> cliente (`conversation-panel.tsx` etc.). Essa função usava `supabaseAdmin`
> diretamente. `supabaseAdmin` (`client.server.ts`) criava o client Supabase
> **no carregamento do módulo** (`export const supabaseAdmin = createClient(...)`).
> Quando o bundler do TanStack Start incluiu esse módulo no bundle do
> **navegador** (o strip de código server-only só funciona de forma confiável
> para o corpo de `.handler()`, não para funções soltas no mesmo arquivo),
> `process.env` no browser é `{}` → service role key vira `""` →
> `createClient(url, "")` lança na hora, quebrando a página inteira antes de
> qualquer render.
> **Fix aplicado (2 camadas):**
> 1. `sendMediaToContact` movida para `src/lib/evolution.server.ts` (arquivo
>    já usado só a partir de handlers/server functions).
> 2. **Defesa em profundidade** — `client.server.ts`: `supabaseAdmin` virou um
>    `Proxy` com inicialização preguiçosa (só chama `createClient` no primeiro
>    uso real, nunca no import). Isso protege contra qualquer repetição futura
>    do mesmo padrão de bug (helper solto usando `supabaseAdmin` fora de um
>    handler), mesmo que aconteça em outro arquivo.
> **Lição:** nunca declarar um `export async function` "solto" (fora de
> `createServerFn().handler()`) num arquivo `.functions.ts` que também é
> importado por componentes de cliente, se essa função usa `supabaseAdmin`.
> Colocar helpers assim em arquivos `.server.ts` dedicados.
> **Recuperação rápida se acontecer de novo:** `npx vercel deploy --prod --force`
> depois do fix (o `--force` é necessário — sem ele a Vercel reaproveita o
> cache de build e reimplanta o MESMO bundle quebrado mesmo com env vars OK).

### Env vars do chatzen (Vercel → Settings → Environment Variables)
| Variável | Valor / origem |
|---|---|
| `EVOLUTION_API_URL` | = `SERVER_URL` do Railway |
| `EVOLUTION_API_KEY` | = `AUTHENTICATION_API_KEY` do Railway |
| `PUBLIC_APP_URL` | URL pública do app (pro webhook: `https://<app>/api/public/evolution/<id>`) |
| `VITE_SUPABASE_URL` / `SUPABASE_URL` | `https://xrezmnaspkctuidehqqi.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | chave anônima (pública por design, vai no navegador) |
| `SUPABASE_SERVICE_ROLE_KEY` | **SEGREDO** — bypassa RLS, só no servidor. Nunca no cliente. |
| `VITE_TURNSTILE_SITE_KEY` | Site key do widget Turnstile (Cloudflare) no `/signup` — pública no bundle |
| `TURNSTILE_SECRET_KEY` | **SEGREDO** — validação `siteverify` no servidor. Sensitive na Vercel. |
| `VITE_TURNSTILE=false` | Opcional: desliga widget (preview/staging). |

**Turnstile (cadastro):** sem site key = comportamento antigo (sem widget). Com site key **e** secret no **mesmo** deploy, e-mail/Google no signup exigem verificação. Só site key sem secret → cadastro falha com “Proteção anti-bot não configurada”. Script do widget: `https://challenges.cloudflare.com/turnstile/v0/api.js` (sem `/v0/` dá 404). Hostname: `chatzen.online`. Erro cliente `400020` = Site Key inválida (não copiar do print — usar Click to copy). Depois de mudar `VITE_TURNSTILE_SITE_KEY`: `npx vercel deploy --prod --force --yes --project hello-tenant-base`.

> Adicionar env var via API da Vercel exige o campo `"type":"encrypted"` no POST
> (sem ele, a API retorna 400). Env var nova só vale após um **redeploy**.

---

## 3. Supabase

- **Projeto:** `xrezmnaspkctuidehqqi` — https://supabase.com/dashboard/project/xrezmnaspkctuidehqqi
- **Faz:** banco Postgres, Auth (Google OAuth + email/senha), Storage (bucket `chat-media`).
- **Chave do Gemini:** fica na tabela `global_settings` (key `gemini_api_key`), **não** em env var.
- **Migrations:** `supabase/manual/*.sql`. Aplicar com `npm run migrations:apply`
  (RPC `public.apply_migration_sql`, service role no `.env`). Conferir:
  `npm run migrations:check`. O Supabase CLI **não** está linkado
  (`supabase/config.toml` ausente) — não usamos `db push` nem `gen types`.

  **Como saber o que falta / aplicar:**

  ```bash
  npm run migrations:check
  npm run migrations:apply
  ```

  Compara `supabase/manual/*.sql` com o ledger `public.schema_manual_migrations`
  (criado em `20260803000000_migration_ledger.sql`) e lista as pendentes. Sai com
  código 1 se houver pendência, então serve de gate antes de deploy.
  Precisa de `SUPABASE_SERVICE_ROLE_KEY` no `.env` — o ledger tem RLS.

  **Ao criar uma migration nova:** timestamp único no nome (já houve 4 colisões,
  que deixavam a ordem de aplicação ambígua) e a última instrução registra o
  próprio arquivo no ledger:

  ```sql
  insert into public.schema_manual_migrations (filename)
  values ('<nome-deste-arquivo>.sql') on conflict (filename) do nothing;
  ```

  ⚠️ O ledger só conhece o que foi registrado nele. O backfill inicial
  (`20260803000100_migration_ledger_backfill.sql`) veio com os 53 arquivos
  históricos **comentados** de propósito, porque não havia registro de quais
  tinham rodado — o que estiver comentado aparece como pendente. As migrations
  do projeto são idempotentes (`if not exists`), então reaplicar é seguro.
  O `migrations:apply` aplica o que o check lista como pendente.
- **Isolamento entre empresas:** RLS por `owner_user_id` + papel (manager vê tudo,
  agente só contatos atribuídos). O frontend lê/escreve direto pelo browser confiando
  na RLS — então **RLS quebrada = vazamento entre empresas**. Ver `SEGURANCA.md`.

### Auth (Google + recuperar senha)

O app já tem as telas. Sem isto no Dashboard o botão Google some e o e-mail
de reset não chega.

1. **Redirect URLs** (Authentication → URL Configuration → Redirect URLs):
   - `https://www.chatzen.online/auth/callback`
   - `https://chatzen.online/auth/callback`
   - `https://www.chatzen.online/auth/callback?type=recovery`
   - `http://localhost:3000/auth/callback`
   - Site URL: `https://www.chatzen.online`
2. **Google:** Authentication → Providers → Google (Client ID/Secret do
   Google Cloud). Authorized redirect do Google Cloud =
   `https://xrezmnaspkctuidehqqi.supabase.co/auth/v1/callback`.
3. **Vercel** (`hello-tenant-base`): `VITE_GOOGLE_AUTH=true` e **redeploy**.
   Sem o flag o botão não renderiza.
4. **E-mail de senha:** Authentication → SMTP (ou o e-mail padrão do Supabase
   ligado). Sem SMTP o “Esqueci minha senha” parece morto.

---

## 3.1 Stripe (assinatura)

Checkout hospedado + Customer Portal. O app **não** guarda cartão. O webhook
`POST /api/public/stripe` grava `profiles.plan` e `subscription_status`.

| Variável (Vercel) | Papel |
|---|---|
| `STRIPE_SECRET_KEY` | API (sk_test / sk_live) |
| `STRIPE_WEBHOOK_SECRET` | Assinatura do webhook (`whsec_…`) |
| `STRIPE_PRICE_COMECAR` | Price mensal Começar (R$ 197) |
| `STRIPE_PRICE_RECEPCAO` | Price mensal Recepção (R$ 297) |
| `STRIPE_PRICE_OPERACAO` | Price mensal Operação (R$ 497) |
| `STRIPE_PORTAL_CONFIGURATION_ID` | Opcional — config do Portal (cancelar no fim do ciclo) |

Criar os 3 Products/Prices (metadata `plan=comecar|recepcao|operacao`):

```bash
npm run stripe:catalog
```

No Dashboard Stripe: webhook apontando para `https://<app>/api/public/stripe`
(eventos `checkout.session.completed`, `customer.subscription.updated`,
`customer.subscription.deleted`, `invoice.paid`). Sem essas vars o checkout
mostra que o pagamento ainda não está ligado.

---

## 4. Checklist de "está tudo no ar?"
```bash
# 1. Evolution respondendo
curl https://aware-love-production.up.railway.app/

# 2. App no ar
curl -I https://hello-tenant-base.vercel.app/

# 3. Supabase respondendo (deve dar 200 e JSON)
curl https://xrezmnaspkctuidehqqi.supabase.co/rest/v1/ -H "apikey: <ANON_KEY>"
```
E no app: Configurações → WhatsApp deve mostrar "Conectado".
