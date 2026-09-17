import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { CHATZEN_DEFAULT_SALES_WHATSAPP_E164 } from "@/lib/chatzen-atendimento";
import { normalizeChatzenSalesWhatsApp } from "@/lib/chatzen-sales-whatsapp";

const SETTING_KEY = "chatzen_sales_whatsapp_e164";

let cache: { e164: string | null; expiresAt: number } | null = null;
const TTL_MS = 60_000;

async function fromGlobalSettings(): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("global_settings")
    .select("value")
    .eq("key", SETTING_KEY)
    .maybeSingle();
  const raw = (data as { value?: string | null } | null)?.value;
  return normalizeChatzenSalesWhatsApp(raw);
}

/**
 * Número do botão flutuante / wa.me da landing.
 * Não inferimos pelo Zernio do super_admin — costuma ser WhatsApp pessoal, não o Oficial do produto.
 */
export async function resolveChatzenSalesWhatsAppE164(): Promise<string | null> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.e164;

  const fromDb = await fromGlobalSettings();
  if (fromDb) {
    cache = { e164: fromDb, expiresAt: now + TTL_MS };
    return fromDb;
  }

  const fromEnv = normalizeChatzenSalesWhatsApp(process.env.CHATZEN_SALES_WHATSAPP);
  if (fromEnv) {
    cache = { e164: fromEnv, expiresAt: now + TTL_MS };
    return fromEnv;
  }

  const fallback = normalizeChatzenSalesWhatsApp(CHATZEN_DEFAULT_SALES_WHATSAPP_E164);
  cache = { e164: fallback, expiresAt: now + TTL_MS };
  return fallback;
}
