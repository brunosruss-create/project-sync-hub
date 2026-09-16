import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { parseUiLocale, type UiLocale } from "@/i18n";
import { DEFAULT_BUSINESS_TIMEZONE, parseBusinessTimezone } from "@/i18n/timezones";
import { resolveWorkspaceOwnerId } from "@/lib/workspace.server";

export type WorkspaceI18n = {
  locale: UiLocale;
  chatLocale: UiLocale;
  timezone: string;
};

async function loadOwnerI18n(ownerId: string): Promise<WorkspaceI18n> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("ui_locale, chat_locale, business_timezone")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data) {
    return { locale: "pt", chatLocale: "pt", timezone: DEFAULT_BUSINESS_TIMEZONE };
  }
  const row = data as {
    ui_locale?: unknown;
    chat_locale?: unknown;
    business_timezone?: unknown;
  };
  const locale = parseUiLocale(row.ui_locale);
  const chatLocale = parseUiLocale(row.chat_locale ?? row.ui_locale);
  return {
    locale,
    chatLocale,
    timezone: parseBusinessTimezone(row.business_timezone),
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
