import { phoneToWhatsapp, toE164 } from "@/lib/phone";

/** Normaliza o número público de vendas do ChatZen para E.164. */
export function normalizeChatzenSalesWhatsApp(raw: unknown): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  return toE164(text, "BR") ?? toE164(text, null);
}

/** Link wa.me para abrir conversa com texto opcional (sem expor API keys). */
export function whatsAppMeHref(e164: string, prefill?: string): string | null {
  const digits = phoneToWhatsapp(e164);
  if (!digits || digits.length < 10) return null;
  const base = `https://wa.me/${digits}`;
  const msg = prefill?.trim();
  if (!msg) return base;
  return `${base}?text=${encodeURIComponent(msg)}`;
}
