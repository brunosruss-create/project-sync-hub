/**
 * Categorias de serviço — módulo puro (UI e servidor importam daqui).
 *
 * As categorias existem para a IA: com catálogo grande ela fala de
 * categorias e recebe no prompt só os serviços que têm a ver com a conversa.
 */

export type UnlistedPolicy = "not_offered" | "quote";

export const UNLISTED_POLICIES: UnlistedPolicy[] = ["not_offered", "quote"];

export type ServiceCategory = {
  id: string;
  name: string;
  scope: string;
  unlisted_policy: UnlistedPolicy;
  sort_order: number;
};

export type SuggestedCategory = { name: string; scope: string; unlisted_policy: UnlistedPolicy };

export function parseUnlistedPolicy(raw: unknown): UnlistedPolicy {
  return raw === "quote" ? "quote" : "not_offered";
}

export function mapCategoryRow(r: Record<string, unknown>): ServiceCategory {
  return {
    id: String(r.id ?? ""),
    name: String(r.name ?? "").trim(),
    scope: typeof r.scope === "string" ? r.scope : "",
    unlisted_policy: parseUnlistedPolicy(r.unlisted_policy),
    sort_order: typeof r.sort_order === "number" ? r.sort_order : 0,
  };
}

export function parseSuggestedCategories(raw: unknown): SuggestedCategory[] {
  if (!Array.isArray(raw)) return [];
  const out: SuggestedCategory[] = [];
  for (const it of raw) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const name = typeof o.name === "string" ? o.name.trim() : "";
    if (!name) continue;
    out.push({
      name: name.slice(0, 80),
      scope: typeof o.scope === "string" ? o.scope.slice(0, 600) : "",
      unlisted_policy: parseUnlistedPolicy(o.unlisted_policy),
    });
  }
  return out;
}

export function compareCategories(a: ServiceCategory, b: ServiceCategory): number {
  return a.sort_order - b.sort_order || a.name.localeCompare(b.name);
}

// ─── Relevância (seleção dos serviços que vão para o prompt) ──────────────

/** Até este tamanho o catálogo inteiro vai para o prompt, como sempre foi. */
export const FULL_CATALOG_LIMIT = 25;
/** Com catálogo grande, no máximo isto de serviços relevantes vai junto. */
export const RELEVANT_SERVICES_LIMIT = 15;

const STOPWORDS = new Set(
  (
    "para pra pro com sem que qual quais quanto quanta como onde quando porque " +
    "uma umas uns dos das nos nas num numa pelo pela pelos pelas esse essa este esta isso isto aquele aquela " +
    "voce voces vcs ola oi bom boa dia tarde noite tudo bem obrigado obrigada favor gostaria queria quero " +
    "preciso fazer faz fazem tem tenho teria seria sera ser estar esta estou muito mais menos sobre tambem " +
    "ainda agora hoje amanha valor preco precos custa orcamento servico servicos meu minha meus minhas " +
    "the and for with what how much you your have does want need can"
  ).split(" "),
);

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function keywordTokens(s: string): string[] {
  const seen = new Set<string>();
  for (const w of normalizeText(s).split(" ")) {
    if (w.length < 3 || STOPWORDS.has(w) || /^\d+$/.test(w)) continue;
    seen.add(w);
  }
  return [...seen];
}

/** "bancos" casa com "banco", "traseiro" com "traseiros" — prefixo comum de 4+. */
function tokenMatches(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 4) return false;
  const n = Math.max(4, min - 2);
  return a.slice(0, n) === b.slice(0, n);
}

function hits(queryTokens: string[], textTokens: string[]): number {
  let n = 0;
  for (const q of queryTokens) if (textTokens.some((t) => tokenMatches(q, t))) n++;
  return n;
}

export type RelevanceItem = {
  name: string;
  description?: string | null;
  category_id?: string | null;
};

/**
 * Escolhe os serviços que têm a ver com o texto da conversa. Nome pesa mais
 * que descrição; categoria citada pelo cliente puxa os serviços dela.
 * Mantém a ordem original entre empates.
 */
export function pickRelevantServices<T extends RelevanceItem>(
  services: T[],
  categories: ServiceCategory[],
  conversationText: string,
  limit: number = RELEVANT_SERVICES_LIMIT,
): T[] {
  const q = keywordTokens(conversationText);
  if (q.length === 0) return [];
  const catScore = new Map<string, number>();
  for (const c of categories) {
    const s = hits(q, keywordTokens(c.name)) * 2 + Math.min(hits(q, keywordTokens(c.scope)), 2);
    if (s > 0) catScore.set(c.id, s);
  }
  const scored = services.map((s, i) => {
    const score =
      hits(q, keywordTokens(s.name)) * 3 +
      Math.min(hits(q, keywordTokens(s.description ?? "")), 3) +
      (s.category_id ? (catScore.get(s.category_id) ?? 0) : 0);
    return { s, i, score };
  });
  return scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.s);
}
