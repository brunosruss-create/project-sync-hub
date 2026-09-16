import {
  parseServiceKind,
  type PriceDisclosurePolicy,
  type ServiceKind,
} from "@/features/services/data";
import type { UiLocale } from "@/i18n/locales";
import {
  DEFAULT_SERVICE_CURRENCY,
  formatServiceMoney,
  type ServiceCurrency,
} from "@/lib/service-currency";

export type CatalogItem = {
  name: string;
  description: string | null;
  duration_minutes: number | null;
  price_cents: number | null;
  price_disclosure_policy?: PriceDisclosurePolicy | null;
  kind?: string | null;
};

/**
 * O texto da moeda é o único pedaço deste prompt que sai literal para o
 * cliente — o resto é instrução interna em português. Por isso ele segue a
 * moeda e o idioma do workspace, não `R$` cravado.
 */
function formatPrice(
  cents: number | null | undefined,
  currency: ServiceCurrency,
  locale: UiLocale,
): string | null {
  if (cents == null || Number.isNaN(cents)) return null;
  return formatServiceMoney(cents, currency, locale);
}

function priceLines(
  s: CatalogItem,
  kind: ServiceKind,
  currency: ServiceCurrency,
  locale: UiLocale,
): string[] {
  const effectivePolicy: PriceDisclosurePolicy = s.price_disclosure_policy ?? "on_request";
  const freeConsult = kind === "consultation" && (!s.price_cents || s.price_cents <= 0);
  if (freeConsult) {
    return [
      "  Valor: gratuita [informe que a consulta não tem custo se o cliente perguntar preço ou se é cobrada]",
    ];
  }
  const price = formatPrice(s.price_cents, currency, locale);
  if (effectivePolicy === "always" && price) {
    return [`  Valor: ${price}`];
  }
  if (effectivePolicy === "on_request" && price) {
    return [
      `  Valor: ${price} [só informe este valor se o cliente perguntar o preço de forma direta e literal — não cite espontaneamente]`,
    ];
  }
  if (effectivePolicy === "never") {
    return [
      "  Valor: (não revelar — se perguntado, diga que os valores são passados por um atendente)",
    ];
  }
  return [];
}

function itemBlock(
  s: CatalogItem,
  kind: ServiceKind,
  currency: ServiceCurrency,
  locale: UiLocale,
): string[] {
  const dur = s.duration_minutes && s.duration_minutes > 0 ? `${s.duration_minutes} min` : null;
  const header = dur ? `- ${s.name} (${dur})` : `- ${s.name}`;
  const desc = (s.description ?? "").trim();
  const descLine = desc
    ? `  Descrição: ${desc}`
    : `  Descrição: (não informada — não invente detalhes; se perguntarem, diga que vai pedir mais informações a um atendente)`;
  return [header, descLine, ...priceLines(s, kind, currency, locale), ""];
}

/**
 * Prompt da IA: consulta e serviço no mesmo cadastro, contextos diferentes.
 * Consulta não entra na resposta de "quais serviços vocês fazem".
 */
export function buildServicesLayer(
  services: CatalogItem[],
  currency: ServiceCurrency = DEFAULT_SERVICE_CURRENCY,
  locale: UiLocale = "pt",
): string {
  if (!services || services.length === 0) {
    return [
      "=== CATÁLOGO OFICIAL DE SERVIÇOS ===",
      "O negócio ainda NÃO tem nenhum serviço cadastrado no sistema.",
      "",
      "REGRAS INVIOLÁVEIS:",
      "1. NÃO liste, descreva, sugira ou cite qualquer serviço — nem genérico, nem do ramo, nem do que 'normalmente' um negócio assim faz.",
      "2. NÃO use a descrição do negócio, o segmento, o nome do estabelecimento ou conhecimento geral do ramo para inferir serviços.",
      "3. Se — e SOMENTE se — o cliente perguntar QUAIS SERVIÇOS o negócio oferece, O QUE VOCÊS FAZEM, ou PREÇOS, responda no espírito de:",
      '   "No momento ainda não temos o catálogo de serviços cadastrado por aqui. Vou encaminhar você para um atendente humano que pode te passar todos os detalhes."',
      "4. ESTA regra NÃO se aplica a perguntas sobre profissionais, horários, endereço, telefone ou agendamento — para essas, use os blocos PROFISSIONAIS, AGENDA e DADOS DE CONTATO. A ausência de catálogo NÃO impede responder essas perguntas.",
      "5. Para agendamento sem serviço específico citado: confirme dia/hora/profissional normalmente; só mencione 'não temos catálogo' se o cliente perguntar QUAL serviço escolher.",
    ].join("\n");
  }

  const consultations = services.filter((s) => parseServiceKind(s.kind) === "consultation");
  const procedures = services.filter((s) => parseServiceKind(s.kind) === "service");
  const lines: string[] = [];

  if (consultations.length > 0) {
    lines.push("=== CONSULTAS (NÃO SÃO SERVIÇOS NEM PROCEDIMENTOS) ===");
    lines.push(
      "Consulta é avaliação, retorno ou primeiro passo. Tudo vira horários na agenda, mas o contexto é outro.",
    );
    lines.push(
      "Quando o cliente perguntar QUAIS SERVIÇOS, O QUE VOCÊS FAZEM ou procedimentos, NÃO liste consulta como se fosse um item do catálogo.",
    );
    lines.push(
      "Informe o valor da consulta (ou que é gratuita) só se o cliente perguntar de consulta / avaliação / retorno — respeitando a linha Valor de cada uma.",
    );
    lines.push(
      'Se o cliente quiser agendar sem citar um procedimento, ofereça a consulta. Se citar um serviço, fale do serviço; a consulta só entra como caminho ("avalia na consulta") quando fizer sentido.',
    );
    lines.push("");
    for (const s of consultations) {
      lines.push(...itemBlock(s, "consultation", currency, locale));
    }
  }

  if (procedures.length > 0) {
    lines.push("=== CATÁLOGO OFICIAL DE SERVIÇOS (FONTE ÚNICA DE VERDADE) ===");
    lines.push(
      "Estes são os ÚNICOS serviços/procedimentos que o negócio oferece. Não mencione, sugira nem invente nenhum outro, mesmo que pareçam óbvios para o ramo.",
    );
    lines.push("");
    for (const s of procedures) {
      lines.push(...itemBlock(s, "service", currency, locale));
    }
    lines.push("REGRAS DE USO DESTE CATÁLOGO:");
    lines.push(
      "1. Ao apresentar os serviços, NÃO recite a lista crua. Use a Descrição de cada serviço para responder de forma natural e contextualizada ao que o cliente perguntou.",
    );
    lines.push(
      '2. Se a pergunta for genérica ("o que vocês fazem?"), faça um resumo curto cobrindo SÓ os serviços desta lista — sem misturar consulta.',
    );
    lines.push(
      '3. Se a pergunta for específica ("vocês fazem X?"), responda APENAS com base na descrição do serviço correspondente.',
    );
    lines.push(
      "4. Se o cliente pedir um serviço que NÃO está nesta lista, diga que esse serviço não consta no catálogo e ofereça encaminhar para um atendente humano. Nunca prometa algo fora desta lista.",
    );
    lines.push(
      "5. NUNCA invente indicações, contraindicações, etapas, materiais ou procedimentos que não estejam na Descrição.",
    );
    lines.push(
      "6. NÃO use a descrição do negócio, o segmento ou o nome do estabelecimento para inferir serviços — eles servem apenas como contexto de tom de voz.",
    );
    lines.push(
      '7. Cada serviço tem sua própria regra de preço na linha "Valor:" acima. Onde disser "(não revelar)", isso é OBRIGATÓRIO e INVIOLÁVEL — nunca informe esse valor sob nenhuma circunstância, mesmo que o cliente insista; responda exatamente que os valores são passados por um atendente.',
    );
  } else if (consultations.length > 0) {
    lines.push("=== CATÁLOGO OFICIAL DE SERVIÇOS ===");
    lines.push(
      "Não há procedimentos/serviços cadastrados. Se perguntarem o que vocês fazem, use a descrição da consulta e ofereça agendar. Não invente procedimentos.",
    );
  }

  return lines.join("\n");
}

export function isCatalogPhotoEligible(kind: unknown): boolean {
  return parseServiceKind(kind) !== "consultation";
}
