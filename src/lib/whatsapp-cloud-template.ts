/** Nome de template WhatsApp Cloud (Meta): lowercase, letras, números e underscore. */
export function slugTemplateName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 512);
}

const META_VAR = /\{\{(\d+)\}\}/g;
const SAMPLE_VALUES = ["Maria", "sábado 15:00", "consulta", "sua clínica"];

function hasWord(s: string): boolean {
  return /[\p{L}\p{N}]/u.test(s);
}

/**
 * A Graph API recusa variável no começo/fim. Ponto, emoji ou espaço depois de
 * `{{2}}` não contam — precisa de uma palavra. Também recusa {{1}}{{2}} coladas.
 */
export function metaBodyVariableIssue(body: string): string | null {
  const text = body.trim();
  const matches = [...text.matchAll(new RegExp(META_VAR.source, "g"))];
  if (matches.length === 0) return null;

  const first = matches[0];
  const last = matches[matches.length - 1];
  const before = text.slice(0, first.index ?? 0);
  const after = text.slice((last.index ?? 0) + last[0].length);

  if (!hasWord(before)) {
    return "A Meta não aceita variável no começo do texto. Comece com uma palavra.";
  }
  if (!hasWord(after)) {
    return "A Meta não aceita variável no fim do texto. Depois da última variável precisa de uma palavra — ponto final sozinho não vale.";
  }
  if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(text)) {
    return "A Meta não aceita duas variáveis seguidas. Coloque texto entre elas.";
  }

  const nums = matches.map((m) => Number(m[1]));
  const unique = [...new Set(nums)].sort((a, b) => a - b);
  if (unique[0] !== 1 || unique.some((n, i) => n !== i + 1)) {
    return "As variáveis precisam aparecer em ordem, sem pular.";
  }
  return null;
}

export function exampleValuesForMetaBody(body: string): string[] {
  const nums = [...body.matchAll(new RegExp(META_VAR.source, "g"))].map((m) => Number(m[1]));
  if (nums.length === 0) return [];
  const max = Math.max(...nums);
  return Array.from({ length: max }, (_, i) => SAMPLE_VALUES[i] ?? `exemplo ${i + 1}`);
}

export function translateMetaTemplateError(raw: string): string {
  const msg = raw.trim();
  if (/start or end/i.test(msg)) {
    return (
      "A Meta não aceita variável no começo nem no fim do texto. " +
      "Depois da última variável precisa de uma palavra — ponto final sozinho não vale."
    );
  }
  if (/example/i.test(msg) && /variable|parameter|body|header/i.test(msg)) {
    return "A Meta pede um exemplo para cada variável do texto. Tente de novo.";
  }
  return msg;
}

/** Corpo pronto para a Zernio/Meta: valida posição das variáveis e manda exemplos. */
export function bodyComponentForMeta(text: string): Record<string, unknown> {
  const body = text.trim();
  const issue = metaBodyVariableIssue(body);
  if (issue) throw new Error(issue);
  const examples = exampleValuesForMetaBody(body);
  return {
    type: "BODY",
    text: body,
    ...(examples.length ? { example: { body_text: [examples] } } : {}),
  };
}

const ZERNIO_COMPONENT_TYPES = new Set([
  "header",
  "body",
  "footer",
  "buttons",
  "limited_time_offer",
  "carousel",
]);

/**
 * A Graph API da Meta usa BODY/HEADER; a Zernio valida discriminator em minúsculas
 * (`body` | `header` | `footer` | `buttons` | …). Sem isto o create estoura
 * "Invalid discriminator value".
 */
export function toZernioTemplateComponents(
  components: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  return components.map((raw) => {
    const type = String(raw.type ?? "").toLowerCase();
    if (!ZERNIO_COMPONENT_TYPES.has(type)) {
      throw new Error(`Componente de template inválido: ${raw.type ?? "(vazio)"}`);
    }
    const out: Record<string, unknown> = { ...raw, type };
    if (typeof raw.format === "string") out.format = raw.format.toLowerCase();
    if (Array.isArray(raw.buttons)) {
      out.buttons = (raw.buttons as Array<Record<string, unknown>>).map((b) => ({
        ...b,
        type: String(b.type ?? "quick_reply").toLowerCase(),
      }));
    }
    return out;
  });
}
