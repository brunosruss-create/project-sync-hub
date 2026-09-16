---
name: chatzen-i18n
description: Idioma do painel ChatZen (PT/EN/ES). Use when adding UI copy, labels, empty states, or toasts that the workspace sees.
---

# i18n ChatZen

PT é a fonte. EN e ES são adaptação (ver `src/i18n/glossary.md`), não Google Translate.

1. Texto novo do **painel** → chave em `src/i18n/messages/pt.ts`, `en.ts` e `es.ts` (mesma árvore).
2. Na UI: `const { t } = useLocale()` de `@/i18n/locale-provider`. `t("channels.title")`.
3. Sem chave nos três: `npm run i18n:check` falha.
4. `t()` cai no PT se faltar EN/ES. Nunca mostrar a chave crua.
5. Locale do painel: `profiles.ui_locale` do **dono**. Membros herdam. Default `pt`. Muda na hora no select (Negócio), sem Salvar o form.
6. Fuso: `business_timezone` (IANA). Lista em `src/i18n/timezones.ts`. Não inferir pelo idioma.
7. Secretária no WhatsApp: `profiles.chat_locale` (avisos, CSAT, lembretes, defaults). Independente do painel.
8. Landing/login: cookie `chatzen_lang`, `?lang=`, `/en` `/es`, senão idioma do browser.
9. Fora do catálogo `t()`: Super Admin, logs, `zernio:*`, Termos EN/ES (arquivo próprio).
10. `throw new Error("…")` em PT só vira chave quando o domínio daquele toast for extraído.
