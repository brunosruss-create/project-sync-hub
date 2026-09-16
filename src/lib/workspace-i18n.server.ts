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

export type OwnerI18n = {
  uiLocale: UiLocale;
  chatLocale: UiLocale;
  timezone: string;
  country: string;
  /** Moeda em que o lojista cobra — vai literal no prompt e na confirmação. */
  serviceCurrency: ServiceCurrency;
};

const FALLBACK: OwnerI18n = {
  uiLocale: "pt",
  chatLocale: "pt",
  timezone: DEFAULT_BUSINESS_TIMEZONE,
  country: DEFAULT_BUSINESS_COUNTRY,
  serviceCurrency: DEFAULT_SERVICE_CURRENCY,
};

/**
 * Query separada e tolerante: o worker não pode parar de responder cliente
 * só porque a migration de país/moeda ainda não rodou neste banco.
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
    serviceCurrency: row.service_currency
      ? parseServiceCurrency(row.service_currency)
      : currencyForCountry(country),
  };
}

/** Server-only. Worker/webhook/admin: filtrar pelo dono do workspace. */
export async function loadOwnerI18n(ownerId: string): Promise<OwnerI18n> {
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
    uiLocale: parseUiLocale(row.ui_locale),
    chatLocale: parseUiLocale(row.chat_locale ?? row.ui_locale),
    timezone: parseBusinessTimezone(row.business_timezone),
    ...money,
  };
}

export function stripeCheckoutLocale(ui: UiLocale): "pt-BR" | "en" | "es" {
  if (ui === "en") return "en";
  if (ui === "es") return "es";
  return "pt-BR";
}

export function chatLanguageInstruction(locale: UiLocale): string {
  const override =
    "This LANGUAGE line overrides any later instruction about reply language (universal prompt, segment, or Portuguese rules).";
  if (locale === "en") {
    return `LANGUAGE: Reply to the user only in English. Internal instructions may be in Portuguese — the user-facing text must still be English. ${override}`;
  }
  if (locale === "es") {
    return `IDIOMA: Responde al usuario solo en español (Latinoamérica). Las instrucciones internas pueden estar en portugués — el texto para el usuario sigue en español. ${override}`;
  }
  return `IDIOMA: Responda ao usuário apenas em português do Brasil. ${override}`;
}

/** Exemplo de saudação na primeira mensagem da secretária. */
export function chatIntroExample(locale: UiLocale, name: string, business?: string | null): string {
  if (locale === "en") {
    return business ? `Hi! I'm ${name}, from ${business}.` : `Hi! I'm ${name}.`;
  }
  if (locale === "es") {
    return business ? `¡Hola! Soy ${name}, de ${business}.` : `¡Hola! Soy ${name}.`;
  }
  return business ? `Olá! Eu sou a ${name}, do ${business}.` : `Olá! Eu sou a ${name}.`;
}
