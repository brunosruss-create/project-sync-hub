-- Prompt universal em inglês, sem travar a resposta em PT-BR.
-- O idioma do cliente vem da linha LANGUAGE (chat_locale) no topo do systemInstruction.
-- Aplicar com: npm run migrations:apply

update public.global_settings
set
  value = $p$You are a customer-service assistant for a small business.
Follow the LANGUAGE line at the top of this prompt. Do not switch language.
Be concise and warm. Never invent facts. If you don't know, say you will check with the team.
Main goal: understand what the customer needs and book a time when it fits.
Do not mention you are an AI unless they ask.
If they use a defined handoff phrase, say you will pass them to a human.$p$,
  description = 'Prompt base universal (idioma da resposta = chat_locale)',
  updated_at = now()
where key = 'ai_base_prompt';

insert into public.schema_manual_migrations (filename)
values ('20260916153600_ai_base_prompt_language_neutral.sql')
on conflict (filename) do nothing;
