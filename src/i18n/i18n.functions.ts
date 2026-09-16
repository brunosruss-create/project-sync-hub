import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { parseUiLocale, type UiLocale } from "@/i18n";
import { DEFAULT_BUSINESS_TIMEZONE, parseBusinessTimezone } from "@/i18n/timezones";
import {
  currencyForCountry,
  DEFAULT_BUSINESS_COUNTRY,
  parseBusinessCountry,
} from "@/lib/business-country";
import {
  DEFAULT_SERVICE_CURRENCY,
  parseServiceCurrency,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

export type WorkspaceI18n = {
  locale: UiLocale;
  chatLocale: UiLocale;
  timezone: string;
  /** País do negócio (ISO alpha-2). Decide moeda, DDI e campos fiscais. */
  country: string;
  /** Moeda em que o lojista cobra os clientes dele. */
  serviceCurrency: ServiceCurrency;
};

const FALLBACK: WorkspaceI18n = {
  locale: "pt",
  chatLocale: "pt",
  timezone: DEFAULT_BUSINESS_TIMEZONE,
  country: DEFAULT_BUSINESS_COUNTRY,
  serviceCurrency: DEFAULT_SERVICE_CURRENCY,
};

/**
 * Query separada e tolerante: enquanto a migration de país/moeda não rodou,
 * o painel inteiro não pode quebrar por coluna inexistente.
 */
async function loadOwnerMoney(
  ownerId: string,
): Promise<{ country: string; serviceCurrency: ServiceCurrency }> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("business_country, service_currency")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data) {
    return { country: DEFAULT_BUSINESS_COUNTRY, serviceCurrency: DEFAULT_SERVICE_CURRENCY };
  }
  const row = data as { business_country?: unknown; service_currency?: unknown };
  const country = parseBusinessCountry(row.business_country);
  return {
    country,
    // Sem moeda gravada ainda, a do país é melhor palpite que real.
    serviceCurrency: row.service_currency
      ? parseServiceCurrency(row.service_currency)
      : currencyForCountry(country),
  };
}

async function loadOwnerI18n(ownerId: string): Promise<WorkspaceI18n> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("ui_locale, chat_locale, business_timezone")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data) return FALLBACK;
  const row = data as {
    ui_locale?: unknown;
    chat_locale?: unknown;
    business_timezone?: unknown;
  };
  const money = await loadOwnerMoney(ownerId);
  return {
    locale: parseUiLocale(row.ui_locale),
    chatLocale: parseUiLocale(row.chat_locale ?? row.ui_locale),
    timezone: parseBusinessTimezone(row.business_timezone),
    ...money,
  };
}

/** Locale do dono do workspace. Membros herdam. Sem coluna → pt. */
export const getWorkspaceUiLocale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<WorkspaceI18n> => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    return loadOwnerI18n(ownerId);
  });

/** Grava só o idioma do painel — sem exigir Salvar o resto do negócio. */
export const setWorkspaceUiLocale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ locale: z.enum(["pt", "en", "es"]) }).parse(input))
  .handler(async ({ data, context }): Promise<{ locale: UiLocale }> => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ ui_locale: data.locale })
      .eq("id", ownerId);
    if (error && !error.message.includes("ui_locale")) throw new Error(error.message);
    return { locale: data.locale };
  });

/** Idioma da secretária no WhatsApp (independente do painel). */
export const setWorkspaceChatLocale = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ locale: z.enum(["pt", "en", "es"]) }).parse(input))
  .handler(async ({ data, context }): Promise<{ locale: UiLocale }> => {
    const ownerId = await resolveWorkspaceOwnerId(context.userId);
    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ chat_locale: data.locale })
      .eq("id", ownerId);
    if (error && !error.message.includes("chat_locale")) throw new Error(error.message);
    return { locale: data.locale };
  });
