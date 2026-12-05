// Acha o serviço do catálogo a partir do nome que a IA escreveu no
// APPOINTMENT_JSON. A IA nem sempre copia o nome letra por letra: troca
// acento ("ecológico" × "ecologico"), maiúscula, espaço, ou abrevia
// ("Revestimento couro ecológico" para "Revestimento em couro ecológico").
// Antes a busca era exata e o cliente, depois de confirmar o horário, ouvia
// "Não consegui localizar esse serviço no nosso catálogo".
//
// Regras puras (sem I/O), testadas em __tests__/service-match.test.ts.

export type MatchableService = { id: string; name: string };

export type ServiceMatch<T extends MatchableService> =
  | { kind: "found"; service: T }
  | { kind: "ambiguous"; candidates: T[] }
  | { kind: "none" };

const STOPWORDS = new Set([
  "a",
  "o",
  "as",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "nos",
  "nas",
  "com",
  "para",
  "pra",
  "por",
  "um",
  "uma",
  "the",
  "of",
  "and",
  "y",
  "el",
  "la",
  "los",
  "las",
  "con",
]);

/** Minúsculas, sem acento, só letras/números separados por um espaço. */
export function normalizeServiceName(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normalizeServiceName(s)
    .split(" ")
    .filter((t) => t && !STOPWORDS.has(t));
}

/**
 * Ordem de tentativa (para na primeira que resolver):
 *  1. nome igual depois de normalizar;
 *  2. as palavras significativas são as mesmas (ignora "de", "em", ordem);
 *  3. todas as palavras do que a IA escreveu estão no nome do catálogo
 *     (ou vice-versa) — só se sobrar UM candidato;
 * Mais de um candidato no passo que resolveu = ambíguo (perguntar ao cliente),
 * nunca chutar.
 */
export function matchServiceByName<T extends MatchableService>(
  services: T[],
  query: string | null | undefined,
): ServiceMatch<T> {
  const q = normalizeServiceName(query ?? "");
  if (!q) return { kind: "none" };

  const pick = (list: T[]): ServiceMatch<T> | null => {
    if (list.length === 1) return { kind: "found", service: list[0] };
    if (list.length > 1) return { kind: "ambiguous", candidates: list };
    return null;
  };

  const exact = pick(services.filter((s) => normalizeServiceName(s.name) === q));
  if (exact) return exact;

  const qTokens = tokens(q);
  if (qTokens.length === 0) return { kind: "none" };
  const qSet = new Set(qTokens);
  const sameWords = pick(
    services.filter((s) => {
      const st = new Set(tokens(s.name));
      return st.size === qSet.size && [...qSet].every((t) => st.has(t));
    }),
  );
  if (sameWords) return sameWords;

  const contained = services.filter((s) => {
    const st = new Set(tokens(s.name));
    if (st.size === 0) return false;
    const qInS = [...qSet].every((t) => st.has(t));
    const sInQ = [...st].every((t) => qSet.has(t));
    return qInS || sInQ;
  });
  return pick(contained) ?? { kind: "none" };
}

// ── Busca do atendente (lista de serviços / orçamento) ──────

/**
 * True se TODAS as palavras digitadas aparecem como começo de alguma palavra
 * do nome (ou da categoria). Ignora acento e maiúscula; a ordem não importa:
 * "hrv couro" acha "Revestimento couro banco HRV".
 */
export function serviceMatchesQuery(
  name: string,
  query: string,
  extra: (string | null | undefined)[] = [],
): boolean {
  const q = normalizeServiceName(query);
  if (!q) return true;
  const hay = [name, ...extra]
    .filter((s): s is string => !!s)
    .map(normalizeServiceName)
    .join(" ")
    .split(" ")
    .filter(Boolean);
  return q.split(" ").every((qt) => hay.some((h) => h.startsWith(qt)));
}

/**
 * Filtra e ordena: nome que começa com o texto digitado primeiro, depois o
 * resto em ordem alfabética.
 */
export function searchServices<T extends { name: string }>(
  list: T[],
  query: string,
  extraOf: (item: T) => (string | null | undefined)[] = () => [],
): T[] {
  const q = normalizeServiceName(query);
  const hits = list.filter((s) => serviceMatchesQuery(s.name, query, extraOf(s)));
  if (!q) return hits;
  const starts = (s: T) => (normalizeServiceName(s.name).startsWith(q) ? 0 : 1);
  return hits
    .slice()
    .sort((a, b) => starts(a) - starts(b) || a.name.localeCompare(b.name, "pt-BR"));
}
