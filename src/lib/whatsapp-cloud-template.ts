/** Nome de template WhatsApp Cloud (Meta): lowercase, letras, números e underscore. */
export function slugTemplateName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 512);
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
