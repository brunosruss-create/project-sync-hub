import { MESSAGE_DEFAULTS, type MessageKey } from "@/lib/message-defaults";
import { metaBodyVariableIssue } from "@/lib/whatsapp-cloud-template";

/**
 * Avisos que o sistema pode mandar no Oficial.
 * Só o lembrete é obrigatório na Meta: sai horas antes, com a conversa fria.
 * Confirmação/reagendar/cancelar na IA usam texto livre (janela de 24h).
 * Os outros ficam como reserva se a recepção mudar a agenda com o chat fechado.
 */
export const NATIVE_META_REQUIRED_KEYS = ["booking_reminder"] as const;

export const NATIVE_META_MESSAGE_KEYS = [
  "booking_reminder",
  "booking_confirmed",
  "booking_rescheduled",
  "booking_cancelled",
  "csat_survey",
] as const;

export type NativeMetaMessageKey = (typeof NATIVE_META_MESSAGE_KEYS)[number];
export type NativeMetaRequiredKey = (typeof NATIVE_META_REQUIRED_KEYS)[number];

export const META_TEMPLATE_LANGUAGE = "pt_BR";
export const META_BODY_MAX = 1024;
export const CUSTOMER_CARE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type NativeTemplateStatus =
  | "not_sent"
  | "pending"
  | "approved"
  | "rejected"
  | "paused";

export type ConvertedMetaBody = {
  body: string;
  paramKeys: string[];
  examples: string[];
};

export class MetaTemplateCopyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetaTemplateCopyError";
  }
}

export function nativeMetaNeedsSubmit(t: {
  status: NativeTemplateStatus;
  sourceChanged?: boolean;
}): boolean {
  if (t.sourceChanged) return true;
  return t.status === "not_sent" || t.status === "rejected" || t.status === "paused";
}

export function isNativeMetaMessageKey(key: string): key is NativeMetaMessageKey {
  return (NATIVE_META_MESSAGE_KEYS as readonly string[]).includes(key);
}

export function isRequiredNativeMetaKey(key: string): key is NativeMetaRequiredKey {
  return (NATIVE_META_REQUIRED_KEYS as readonly string[]).includes(key);
}

/** Checklist / botão geral: só o que precisa da Meta para o produto funcionar. */
export function nativeMetaRequiredNeedsSubmit(
  templates: ReadonlyArray<{
    key: string;
    status: NativeTemplateStatus;
    sourceChanged?: boolean;
  }>,
): boolean {
  return templates.some((t) => isRequiredNativeMetaKey(t.key) && nativeMetaNeedsSubmit(t));
}

export function nativeMetaRequiredApproved(
  templates: ReadonlyArray<{
    key: string;
    status: NativeTemplateStatus;
    sourceChanged?: boolean;
  }>,
): boolean {
  const required = templates.filter((t) => isRequiredNativeMetaKey(t.key));
  return (
    required.length === NATIVE_META_REQUIRED_KEYS.length &&
    required.every((t) => t.status === "approved" && !t.sourceChanged)
  );
}

export function allowedPlaceholderNames(key: NativeMetaMessageKey): Set<string> {
  return new Set(
    MESSAGE_DEFAULTS[key].placeholders.map((p) => p.replace(/[{}]/g, "").trim()).filter(Boolean),
  );
}

/** Converte `{{cliente}}` → `{{1}}` na ordem de aparição. Mesma variável reusa o mesmo índice. */
export function convertCopyToMetaBody(
  sourceText: string,
  key: NativeMetaMessageKey,
): ConvertedMetaBody {
  const allowed = allowedPlaceholderNames(key);
  const paramKeys: string[] = [];
  const indexByName = new Map<string, number>();

  const body = sourceText.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => {
    if (!allowed.has(name)) {
      throw new MetaTemplateCopyError(`A variável {{${name}}} não existe nesta mensagem.`);
    }
    let idx = indexByName.get(name);
    if (idx == null) {
      paramKeys.push(name);
      idx = paramKeys.length;
      indexByName.set(name, idx);
    }
    return `{{${idx}}}`;
  });

  if (!body.trim()) {
    throw new MetaTemplateCopyError("O texto da mensagem está vazio.");
  }
  if (body.length > META_BODY_MAX) {
    throw new MetaTemplateCopyError("O texto ficou longo demais para a Meta (máximo 1024 caracteres).");
  }
  if (/\{\{\d+\}\}\s*\{\{\d+\}\}/.test(body)) {
    throw new MetaTemplateCopyError(
      "A Meta não aceita duas variáveis coladas. Coloque texto entre elas.",
    );
  }
  const endIssue = metaBodyVariableIssue(body);
  if (endIssue) throw new MetaTemplateCopyError(endIssue);

  const preview = MESSAGE_DEFAULTS[key].preview;
  const examples = paramKeys.map((k) => preview[k] || "exemplo");
  return { body, paramKeys, examples };
}

export function baseNativeTemplateName(key: NativeMetaMessageKey): string {
  return `cz_${key}`;
}

/**
 * True quando o nome é de um aviso automático (`cz_<key>` ou `cz_<key>_vN`).
 * A aba Modelos usa isto para separar automáticos de avulsos e não duplicar.
 */
const NATIVE_TEMPLATE_NAME_RE = new RegExp(
  `^cz_(?:${NATIVE_META_MESSAGE_KEYS.join("|")})(?:_v\\d+)?$`,
);

export function isNativeTemplateName(name: string | null | undefined): boolean {
  if (!name) return false;
  return NATIVE_TEMPLATE_NAME_RE.test(name.trim());
}

/**
 * Nome estável `cz_{key}`. Depois de aprovado, texto novo vira `_v2`, `_v3`…
 * Recusado/pendente reenvia o mesmo nome.
 */
export function nextNativeTemplateName(args: {
  key: NativeMetaMessageKey;
  currentName: string | null;
  status: string | null;
  sourceChanged: boolean;
}): string {
  const base = baseNativeTemplateName(args.key);
  if (!args.currentName) return base;
  if (args.status === "approved" && args.sourceChanged) {
    const m = args.currentName.match(/_v(\d+)$/);
    const n = m ? Number(m[1]) + 1 : 2;
    return `${base}_v${n}`;
  }
  return args.currentName;
}

export function mapMetaApiStatus(raw: string | null | undefined): NativeTemplateStatus | null {
  const s = String(raw ?? "").toUpperCase();
  if (s === "APPROVED") return "approved";
  if (s === "REJECTED") return "rejected";
  if (s === "PAUSED" || s === "DISABLED") return "paused";
  if (
    s === "PENDING" ||
    s === "PENDING_REVIEW" ||
    s === "IN_APPEAL" ||
    s === "RECEIVED" ||
    s === "SUBMITTED"
  ) {
    return "pending";
  }
  return null;
}

export function bodyParamsFromVars(
  paramKeys: string[],
  vars: Record<string, string | number | null | undefined>,
): string[] {
  return paramKeys.map((k) => {
    const v = vars[k];
    return v === null || v === undefined ? "" : String(v);
  });
}

export function isWithinCustomerCareWindow(
  lastInboundAt: string | null | undefined,
  now = Date.now(),
): boolean {
  if (!lastInboundAt) return false;
  const t = new Date(lastInboundAt).getTime();
  if (!Number.isFinite(t)) return false;
  return now - t < CUSTOMER_CARE_WINDOW_MS;
}

export function effectiveMessageText(key: MessageKey, stored: string | null | undefined): string {
  const trimmed = typeof stored === "string" ? stored.trim() : "";
  return trimmed || MESSAGE_DEFAULTS[key].default;
}
