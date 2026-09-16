import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  SUPPORT_KB_COLUMNS,
  mapSupportKbRow,
  type SupportKbRow,
} from "@/features/support/support-ticket-row";
import type { SupportTicketCategory } from "@/lib/support-ticket-transitions";

export type KbSnippet = { title: string; content: string };

const KB_STOP = new Set([
  "a", "o", "os", "as", "um", "uma", "de", "da", "do", "das", "dos", "e", "em",
  "para", "por", "com", "que", "qual", "quais", "vs", "tem", "the", "and", "or",
  "nao", "não", "sim", "meu", "minha", "esse", "essa", "este", "esta", "isso",
  "como", "mais", "entre", "quanto", "custa",
]);

/** `websearch` com OR: `plain` ANDa todos os tokens e zera FAQ longas. */
export function kbSearchQuery(raw: string): string {
  const words = raw
    .slice(0, 240)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !KB_STOP.has(w.toLowerCase()));
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const w of words) {
    const key = w.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(w);
    if (unique.length >= 10) break;
  }
  return unique.join(" or ");
}

/** Full-text na coluna gerada `search`. Query vazia → []. */
export async function searchSupportKb(
  query: string,
  limit = 5,
  locale: "pt" | "en" | "es" = "pt",
): Promise<KbSnippet[]> {
  const q = kbSearchQuery(query);
  if (!q) return [];
  const { data, error } = await supabaseAdmin
    .from("support_kb")
    .select("title,content")
    .eq("is_active", true)
    .eq("locale", locale)
    .textSearch("search", q, { type: "websearch", config: "portuguese" })
    .limit(limit);
  if (error) {
    if (/locale/i.test(error.message)) {
      const retry = await supabaseAdmin
        .from("support_kb")
        .select("title,content")
        .eq("is_active", true)
        .textSearch("search", q, { type: "websearch", config: "portuguese" })
        .limit(limit);
      if (retry.error) {
        console.warn("[support-kb] textSearch falhou:", retry.error.message);
        return [];
      }
      return (retry.data ?? []).map((r) => ({
        title: typeof r.title === "string" ? r.title : "",
        content: typeof r.content === "string" ? r.content : "",
      }));
    }
    console.warn("[support-kb] textSearch falhou:", error.message);
    return [];
  }
  return (data ?? []).map((r) => ({
    title: typeof r.title === "string" ? r.title : "",
    content: typeof r.content === "string" ? r.content : "",
  }));
}

export async function listSupportKb(): Promise<SupportKbRow[]> {
  const { data, error } = await supabaseAdmin
    .from("support_kb")
    .select(SUPPORT_KB_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => mapSupportKbRow(r));
}

export async function createSupportKbArticle(opts: {
  title: string;
  content: string;
  category: SupportTicketCategory | null;
  source: string;
}): Promise<SupportKbRow> {
  const { data, error } = await supabaseAdmin
    .from("support_kb")
    .insert({
      title: opts.title,
      content: opts.content,
      category: opts.category,
      source: opts.source,
      is_active: true,
      locale: "pt",
    })
    .select(SUPPORT_KB_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao criar artigo");
  return mapSupportKbRow(data);
}

export async function setSupportKbActive(id: string, isActive: boolean): Promise<SupportKbRow> {
  const { data, error } = await supabaseAdmin
    .from("support_kb")
    .update({ is_active: isActive })
    .eq("id", id)
    .select(SUPPORT_KB_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || "Falha ao atualizar artigo");
  return mapSupportKbRow(data);
}
