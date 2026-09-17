import {
  AsYouType,
  getExampleNumber,
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from "libphonenumber-js";
import examples from "libphonenumber-js/examples.mobile.json";
import { DEFAULT_BUSINESS_COUNTRY, parseBusinessCountry } from "@/lib/business-country";

/**
 * Telefone em E.164 (`+5511993597968`) é a única forma que guardamos.
 *
 * Antes cada arquivo tinha a sua: o modal devolvia `+55…`, a confirmação de
 * agendamento devolvia `55…` sem mais, e o resto gravava só dígitos. Dava para
 * o mesmo cliente virar três contatos. E o casamento pelos últimos 10 dígitos
 * confundia países: `+52 1155512345` e `+55 1155512345` terminam igual e
 * viravam a mesma conversa.
 */
export type E164 = string;

export function onlyDigits(raw: unknown): string {
  return String(raw ?? "").replace(/\D/g, "");
}

function parse(raw: unknown, country?: string | null): PhoneNumber | undefined {
  const text = String(raw ?? "").trim();
  if (!text) return undefined;
  // "0055 11…" é como alguns aparelhos exportam contato.
  const cleaned = text.startsWith("00") ? `+${text.slice(2)}` : text;
  return parsePhoneNumberFromString(cleaned, parseBusinessCountry(country) as never);
}

/**
 * Texto digitado → E.164, ou null se não der para confiar.
 *
 * `country` é o país do negócio e serve só de palpite: quem digita `+351…`
 * continua sendo português mesmo num workspace brasileiro.
 */
export function toE164(raw: unknown, country?: string | null): E164 | null {
  const parsed = parse(raw, country);
  return parsed?.isValid() ? parsed.number : null;
}

export function isValidPhone(raw: unknown, country?: string | null): boolean {
  return toE164(raw, country) !== null;
}

/** Como o número aparece para quem é daquele país: `(11) 99359-7968`. */
export function formatPhoneNational(raw: unknown, country?: string | null): string {
  const parsed = parse(raw, country);
  return parsed?.isValid() ? parsed.formatNational() : String(raw ?? "");
}

/** Com DDI, para contato de outro país: `+351 912 345 678`. */
export function formatPhoneInternational(raw: unknown, country?: string | null): string {
  const parsed = parse(raw, country);
  return parsed?.isValid() ? parsed.formatInternational() : String(raw ?? "");
}

/**
 * Nacional quando o contato é do mesmo país do negócio, internacional quando
 * não é — é a informação que o atendente precisa ao bater o olho na lista.
 */
export function formatPhoneForWorkspace(raw: unknown, country?: string | null): string {
  const parsed = parse(raw, country);
  if (!parsed?.isValid()) return String(raw ?? "");
  return parsed.country === parseBusinessCountry(country)
    ? parsed.formatNational()
    : parsed.formatInternational();
}

export function phoneCountry(raw: unknown, country?: string | null): string | null {
  return parse(raw, country)?.country ?? null;
}

/**
 * O WhatsApp brasileiro é inconsistente com o nono dígito: número de celular
 * habilitado antes de 2012 às vezes chega no JID sem o 9. Este é o único lugar
 * do código que sabe disso — em vez de casar pelos últimos dígitos e arriscar
 * juntar gente de países diferentes, geramos as duas formas exatas.
 */
export function phoneMatchVariants(raw: unknown, country?: string | null): E164[] {
  const e164 = toE164(raw, country);
  if (!e164) {
    // Número que não valida ainda precisa casar consigo mesmo.
    const digits = onlyDigits(raw);
    return digits ? [`+${digits}`] : [];
  }
  const variants = new Set<E164>([e164]);
  if (e164.startsWith("+55")) {
    const national = e164.slice(3);
    // DDD(2) + 9 dígitos começando em 9 → também tente sem o nono.
    if (national.length === 11 && national[2] === "9") {
      variants.add(`+55${national.slice(0, 2)}${national.slice(3)}`);
    }
    // DDD(2) + 8 dígitos de celular → também tente com o nono.
    if (national.length === 10 && /^[6-9]/.test(national.slice(2))) {
      variants.add(`+55${national.slice(0, 2)}9${national.slice(2)}`);
    }
  }
  return [...variants];
}

/**
 * Uma forma só por pessoa, para agrupar e comparar. O celular brasileiro
 * antigo canoniza COM o nono dígito: as duas variantes caem na mesma chave.
 */
export function phoneCanonicalKey(raw: unknown, country?: string | null): E164 | null {
  const variants = phoneMatchVariants(raw, country);
  if (variants.length === 0) return null;
  // A forma mais longa é a moderna (com o 9) — é a que vale como canônica.
  return variants.reduce((a, b) => (b.length > a.length ? b : a));
}

export function phonesMatch(a: unknown, b: unknown, country?: string | null): boolean {
  const ka = phoneCanonicalKey(a, country);
  const kb = phoneCanonicalKey(b, country);
  return !!ka && !!kb && ka === kb;
}

/**
 * Valores para buscar no banco. Inclui as variantes em E.164 e as mesmas sem
 * o `+`, porque linha gravada antes da normalização guardava só dígitos.
 */
export function phoneLookupValues(raw: unknown, country?: string | null): string[] {
  const variants = phoneMatchVariants(raw, country);
  return [...new Set(variants.flatMap((v) => [v, v.slice(1)]))];
}

// ===== WhatsApp =====

/** `5511993597968@s.whatsapp.net` → `+5511993597968`. */
export function phoneFromJid(jid: unknown): E164 | null {
  const raw =
    String(jid ?? "")
      .split("@")[0]
      ?.split(":")[0] ?? "";
  const digits = onlyDigits(raw);
  // Menos que isso não é telefone — é id de grupo ou lixo.
  if (digits.length < 8) return null;
  return toE164(`+${digits}`) ?? `+${digits}`;
}

/** E.164 → o que a Evolution e a Cloud API esperam: dígitos, sem `+`. */
export function phoneToWhatsapp(raw: unknown, country?: string | null): string {
  return onlyDigits(toE164(raw, country) ?? raw);
}

export function jidFromPhone(raw: unknown, country?: string | null): string {
  return `${phoneToWhatsapp(raw, country)}@s.whatsapp.net`;
}

/**
 * Formata enquanto a pessoa digita. Sem isto o campo ou fica cru ou usa a
 * máscara brasileira `(DD) NNNNN-NNNN`, que não faz sentido em Lisboa.
 */
export function formatPhoneAsYouType(raw: string, country?: string | null): string {
  const text = String(raw ?? "");
  if (!text.trim()) return "";
  return new AsYouType(parseBusinessCountry(country) as never).input(text);
}

/**
 * Use no `onChange` do input — grava o valor já formatado uma vez.
 * Reformatar no `value={…}` quebra backspace/delete (formatação em cima de formatação).
 */
export function applyPhoneAsYouType(raw: string, country?: string | null): string {
  const text = String(raw ?? "");
  if (!text) return "";
  return new AsYouType(parseBusinessCountry(country) as never).input(text);
}

/** Placeholder do campo, no formato de quem vai preencher. */
/**
 * Exemplo de celular do próprio país, tirado dos metadados da lib — uma lista
 * escrita à mão envelhece e, pior, faz um lojista boliviano ver máscara de
 * São Paulo quando o país dele não está nela.
 */
export function phonePlaceholder(country?: string | null): string {
  const code = parseBusinessCountry(country);
  const sample = getExampleNumber(code as CountryCode, examples);
  return sample ? sample.formatNational() : "";
}
