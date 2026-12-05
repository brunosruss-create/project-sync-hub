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
import { HANDOFF_MARKER } from "@/lib/ai-handoff";
import {
  compareCategories,
  FULL_CATALOG_LIMIT,
  pickRelevantServices,
  type ServiceCategory,
} from "@/lib/service-categories";

export type CatalogItem = {
  /** Quando presente, vai no cabeçalho para a IA copiar no APPOINTMENT_JSON. */
  id?: string | null;
  name: string;
  description: string | null;
  duration_minutes: number | null;
  price_cents: number | null;
  price_disclosure_policy?: PriceDisclosurePolicy | null;
  kind?: string | null;
  category_id?: string | null;
};

export type ServicesLayerOptions = {
  /** Categorias do workspace (opcional). */
  categories?: ServiceCategory[];
  /** Texto recente da conversa — usado para escolher os serviços relevantes. */
  conversationText?: string;
};

/** Linha final que a IA escreve quando vai montar orçamento / verificar. */
const HANDOFF_LINE = `No FINAL da resposta, numa linha própria, escreva ${HANDOFF_MARKER}{"summary":"<resumo do pedido para a equipe>"}`;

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
  customQuote = false,
): string[] {
  const effectivePolicy: PriceDisclosurePolicy = s.price_disclosure_policy ?? "on_request";
  if (customQuote && kind === "service" && (effectivePolicy === "never" || !s.price_cents)) {
    return [
      '  Valor: sob medida — não informe valor nem faixa e não diga que "é sob orçamento"; quando tiver o básico do pedido, diga que vai montar o orçamento e peça para o cliente aguardar um instante',
    ];
  }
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
  customQuote = false,
): string[] {
  const dur = s.duration_minutes && s.duration_minutes > 0 ? `${s.duration_minutes} min` : null;
  const idTag = s.id ? ` [service_id:${s.id}]` : "";
  const header = (dur ? `- ${s.name} (${dur})` : `- ${s.name}`) + idTag;
  const desc = (s.description ?? "").trim();
  const descLine = desc
    ? `  Descrição: ${desc}`
    : `  Descrição: (não informada — não invente detalhes; se perguntarem, diga que vai pedir mais informações a um atendente)`;
  return [header, descLine, ...priceLines(s, kind, currency, locale, customQuote), ""];
}

/**
 * Prompt da IA: consulta e serviço no mesmo cadastro, contextos diferentes.
 * Consulta não entra na resposta de "quais serviços vocês fazem".
 */
export function buildServicesLayer(
  services: CatalogItem[],
  currency: ServiceCurrency = DEFAULT_SERVICE_CURRENCY,
  locale: UiLocale = "pt",
  opts: ServicesLayerOptions = {},
): string {
  const categories = [...(opts.categories ?? [])].filter((c) => c.name).sort(compareCategories);
  if (categories.length > 0) {
    return buildCategorizedLayer(services ?? [], categories, currency, locale, opts);
  }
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
  const allProcedures = services.filter((s) => parseServiceKind(s.kind) === "service");
  // Catálogo grande: só os serviços ligados à conversa vão para o prompt.
  const partial = allProcedures.length > FULL_CATALOG_LIMIT;
  const procedures = partial
    ? pickRelevantServices(allProcedures, [], opts.conversationText ?? "")
    : allProcedures;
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

  if (partial) {
    lines.push(...partialCatalogLines(procedures, allProcedures.length, currency, locale));
  } else if (procedures.length > 0) {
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

/** Catálogo grande sem categorias: só os relevantes, e a IA não nega o que não vê. */
function partialCatalogLines(
  shown: CatalogItem[],
  total: number,
  currency: ServiceCurrency,
  locale: UiLocale,
): string[] {
  const lines = [
    "=== CATÁLOGO DE SERVIÇOS (TRECHO RELACIONADO À CONVERSA) ===",
    `O negócio tem ${total} serviços cadastrados. Abaixo estão SÓ os que têm relação com o que o cliente falou até agora${shown.length === 0 ? " — nenhum por enquanto" : ""}.`,
    "",
  ];
  for (const s of shown) lines.push(...itemBlock(s, "service", currency, locale));
  lines.push(
    "REGRAS DE USO DESTE CATÁLOGO:",
    '1. Pergunta genérica ("o que vocês fazem?"): responda em uma ou duas frases sobre o tipo de trabalho, com base nos serviços acima e na descrição do negócio, e pergunte o que o cliente precisa. NÃO tente listar tudo.',
    "2. Serviço que está acima: responda APENAS com base na descrição dele e respeite a linha Valor.",
    `3. Serviço que NÃO está acima: NÃO diga que não fazemos — pode estar no cadastro completo. Diga que vai verificar e peça para o cliente aguardar um instante. ${HANDOFF_LINE}`,
    "4. NUNCA invente serviços, etapas, materiais ou preços que não estejam acima.",
    '5. Onde a linha Valor disser "(não revelar)", isso é OBRIGATÓRIO — nunca informe o valor.',
  );
  return lines;
}

/**
 * Catálogo com categorias: a IA fala por categoria e recebe só os serviços
 * relevantes quando o catálogo é grande. Categorias "sob medida" (quote)
 * transformam pedido fora da lista em orçamento — sem dizer "é sob orçamento".
 */
function buildCategorizedLayer(
  services: CatalogItem[],
  categories: ServiceCategory[],
  currency: ServiceCurrency,
  locale: UiLocale,
  opts: ServicesLayerOptions,
): string {
  const consultations = services.filter((s) => parseServiceKind(s.kind) === "consultation");
  const allProcedures = services.filter((s) => parseServiceKind(s.kind) === "service");
  const partial = allProcedures.length > FULL_CATALOG_LIMIT;
  const shown = partial
    ? pickRelevantServices(allProcedures, categories, opts.conversationText ?? "")
    : allProcedures;
  const catById = new Map(categories.map((c) => [c.id, c]));
  const countByCat = new Map<string, number>();
  for (const s of allProcedures) {
    if (s.category_id && catById.has(s.category_id)) {
      countByCat.set(s.category_id, (countByCat.get(s.category_id) ?? 0) + 1);
    }
  }
  const anyQuote = categories.some((c) => c.unlisted_policy === "quote");
  const lines: string[] = [];

  if (consultations.length > 0) {
    lines.push("=== CONSULTAS (NÃO SÃO SERVIÇOS NEM PROCEDIMENTOS) ===");
    lines.push(
      "Consulta é avaliação, retorno ou primeiro passo. Não apresente consulta como categoria nem como item do catálogo; ofereça quando o cliente quiser agendar sem citar um serviço.",
    );
    lines.push("");
    for (const s of consultations) lines.push(...itemBlock(s, "consultation", currency, locale));
  }

  lines.push("=== CATEGORIAS DE SERVIÇO (O QUE O NEGÓCIO FAZ) ===");
  for (const c of categories) {
    const scope = c.scope.trim();
    const tag = c.unlisted_policy === "quote" ? " [SOB MEDIDA]" : "";
    lines.push(`- ${c.name}${tag}${scope ? ` — ${scope}` : ""}`);
  }
  if (anyQuote) {
    lines.push(
      "[SOB MEDIDA] = trabalho feito sob medida para cada cliente: todo pedido que se encaixa nessa categoria é algo que o negócio faz, mesmo que não esteja na lista de serviços.",
    );
  }
  lines.push("");

  lines.push(
    partial
      ? `=== SERVIÇOS CADASTRADOS RELACIONADOS À CONVERSA (de ${allProcedures.length} no total) ===`
      : "=== SERVIÇOS CADASTRADOS (FONTE ÚNICA DE VERDADE) ===",
  );
  if (shown.length === 0) {
    lines.push(
      partial
        ? "(nenhum serviço cadastrado tem relação com a conversa até agora)"
        : "(nenhum serviço cadastrado ainda — use só as categorias)",
    );
    lines.push("");
  }
  const groups = new Map<string, CatalogItem[]>();
  for (const s of shown) {
    const key = s.category_id && catById.has(s.category_id) ? s.category_id : "";
    groups.set(key, [...(groups.get(key) ?? []), s]);
  }
  for (const c of categories) {
    const items = groups.get(c.id);
    if (!items) continue;
    lines.push(`[Categoria: ${c.name}]`);
    for (const s of items) {
      lines.push(...itemBlock(s, "service", currency, locale, c.unlisted_policy === "quote"));
    }
  }
  const loose = groups.get("");
  if (loose) {
    lines.push("[Sem categoria]");
    for (const s of loose) lines.push(...itemBlock(s, "service", currency, locale));
  }

  const notListed = anyQuote
    ? "Pedido que NÃO está na lista acima e não se encaixa numa categoria [SOB MEDIDA]"
    : "Pedido que NÃO está na lista acima";
  const notFound = partial
    ? `${notListed}: NÃO diga que não fazemos — a lista acima é só um trecho do catálogo. Diga que vai verificar e peça para o cliente aguardar um instante. ${HANDOFF_LINE}`
    : `${notListed}: diga que esse serviço não consta no catálogo e ofereça encaminhar para um atendente humano. Nunca prometa algo fora da lista.`;

  lines.push("REGRAS DE USO DESTE CATÁLOGO:");
  lines.push(
    '1. Pergunta genérica ("quais serviços?", "o que vocês fazem?"): responda com as CATEGORIAS, numa frase natural (sem lista numerada), e pergunte o que o cliente precisa. NÃO recite a lista de serviços. Só cite serviços específicos se o cliente perguntar de uma categoria ou de um serviço.',
  );
  lines.push(
    '2. Para entender o pedido, compare com o nome e a descrição das categorias e dos serviços — o cliente usa palavras dele ("banco rasgado" é conserto de banco).',
  );
  lines.push(
    "3. Serviço que está na lista: responda APENAS com base na descrição dele e respeite a linha Valor.",
  );
  if (anyQuote) {
    lines.push(
      `4. Pedido que se encaixa numa categoria [SOB MEDIDA] (esteja ou não na lista): é algo que o negócio faz. NÃO diga que não consta, NÃO diga que "é sob orçamento", NÃO dê preço, faixa de preço nem prazo. Entenda o básico do pedido (sem interrogatório) e diga que vai montar o orçamento, pedindo para o cliente aguardar um instante. NÃO diga que vai passar para outra pessoa ou para a equipe. ${HANDOFF_LINE}`,
    );
    lines.push(`5. ${notFound}`);
  } else {
    lines.push(`4. ${notFound}`);
  }
  lines.push(
    "- NUNCA invente serviços, indicações, etapas, materiais ou preços que não estejam nas descrições.",
  );
  lines.push(
    "- NÃO use o segmento ou o nome do estabelecimento para inferir serviços além das categorias acima.",
  );
  lines.push(
    '- Onde a linha Valor disser "(não revelar)", isso é OBRIGATÓRIO e INVIOLÁVEL — nunca informe esse valor.',
  );
  return lines.join("\n");
}

export function isCatalogPhotoEligible(kind: unknown): boolean {
  return parseServiceKind(kind) !== "consultation";
}
