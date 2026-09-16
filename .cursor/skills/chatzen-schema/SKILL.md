---
name: chatzen-schema
description: Migrations manuais do Supabase no ChatZen. Use when adding columns, indexes, RLS, job_type, or any SQL schema change.
---

# Schema ChatZen

1. Arquivo novo em `supabase/manual/YYYYMMDDHHMMSS_descricao.sql` — timestamp **único** (já houve colisão).
2. SQL idempotente (`if not exists`, `on conflict do nothing`).
3. Última instrução obrigatória (senão o check não vê o arquivo):

```sql
insert into public.schema_manual_migrations (filename)
values ('<nome-deste-arquivo>.sql') on conflict (filename) do nothing;
```

4. Aplicar: `npm run migrations:apply` (service role + RPC). **Não** colar no SQL Editor, salvo se o apply falhar porque a RPC não existe.
5. Conferir: `npm run migrations:check`.
6. MCP Supabase: **só leitura**. Não usar o MCP para aplicar DDL.

RLS nova: lembrar que o browser depende dela. Policy frouxa vaza workspace. Worker/webhook ignoram RLS — o filtro `owner_user_id` no código continua obrigatório.
