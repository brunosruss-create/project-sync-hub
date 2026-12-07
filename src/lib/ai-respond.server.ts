import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  buildHandoffLayer,
  countAiStreak,
  handoffMaxMessages,
  handoffNoteText,
  isLastAiTurn,
  parseHandoff,
  parseHandoffMode,
  type HandoffParse,
} from "@/lib/ai-handoff";
import {
  createAppointmentFromAI,
  createAppointmentBatchFromAI,
  rescheduleAppointmentFromAI,
  cancelAppointmentFromAI,
  sendServicePhotoFromAI,
} from "@/lib/booking-confirmation.server";
import {
  extractAppointmentPayloads,
  extractJsonBlocks,
  extractLeadSuggestion,
  stripProtocolBlocks,
} from "@/lib/appointment-json";
import { defaultMessageText } from "@/lib/message-defaults-i18n";
import {
  chatIntroExample,
  chatLanguageInstruction,
  loadOwnerI18n,
} from "@/lib/workspace-i18n.server";
import { localeToBcp47, type UiLocale } from "@/i18n";

import { describeHours, effectiveHours, formatGmtOffset, type RawHours } from "@/lib/working-hours";
import {
  nextOpenSlots,
  formatOpenSlotsForPrompt,
  type BusyAppointment,
} from "@/lib/appointment-availability";
import { renderTemplate } from "@/lib/message-templates";
import { FIELD_LABELS } from "@/lib/field-labels";
import { GENERAL_INFO_LABELS } from "@/lib/general-info-labels";
import { RetryableJobError, retryableErrorFromHttp } from "@/lib/job-retry";
import { withGeminiSlot } from "@/lib/gemini-slot";
import { buildServicesLayer, isCatalogPhotoEligible } from "@/lib/service-catalog";
import { mapCategoryRow, type ServiceCategory } from "@/lib/service-categories";

type DayCfg = {
  enabled?: boolean;
  active?: boolean;
  start?: string;
  end?: string;
};
type WorkingHours = Record<string, DayCfg>;

// Mapeia índice 0..6 (domingo=0) para as várias chaves aceitas.
const DAY_KEYS: string[][] = [
  ["sunday", "sun", "dom", "domingo"],
  ["monday", "mon", "seg", "segunda", "segunda-feira"],
  ["tuesday", "tue", "ter", "terca", "terça", "terca-feira", "terça-feira"],
  ["wednesday", "wed", "qua", "quarta", "quarta-feira"],
  ["thursday", "thu", "qui", "quinta", "quinta-feira"],
  ["friday", "fri", "sex", "sexta", "sexta-feira"],
  ["saturday", "sat", "sab", "sábado", "sabado"],
];

function parseHM(v: string | undefined, fallback: number): number {
  if (!v || typeof v !== "string") return fallback;
  const [hStr, mStr] = v.split(":");
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr ?? "0", 10);
  if (Number.isNaN(h)) return fallback;
  return h * 60 + (Number.isNaN(m) ? 0 : m);
}

type PhotoSendPolicy = "never" | "on_request" | "proactive";

interface AiBehaviorConfig {
  ai_introduce_by_name: boolean;
  ai_declare_as_ai: boolean;
  ai_mention_business_name: boolean;
  ai_has_multiple_professionals: boolean;
  ai_can_reschedule: boolean;
  ai_can_cancel: boolean;
  ai_min_advance_hours: number;
  ai_required_fields: string[] | null;
  ai_custom_questions: string[];
  ai_max_questions_per_message: number;
  ai_can_share_contact_info: boolean;
}

export type AiRunInput = {
  workspace_owner_id: string;
  contact_id?: string | null;
  message: string;
  conversation_history?: { role: "user" | "assistant"; content: string }[];
  preview?: boolean;
  /** Stable id da mensagem do WhatsApp (m.key.id). Quando presente, é usado como dedup_key. */
  wa_message_id?: string | null;
  /** Nome do cliente (pushName do WhatsApp). Usado como default no agendamento. */
  contact_name?: string | null;
  /** Telefone do cliente (já é o WhatsApp). Usado como default no agendamento — IA não deve pedir. */
  contact_phone?: string | null;
  /** Áudio (base64 + mimeType) para Gemini processar nativamente. */
  audio?: { data: string; mimeType: string } | null;
  /** Imagem (base64 + mimeType) que o cliente enviou, para Gemini enxergar. */
  image?: { data: string; mimeType: string } | null;
  /** Resumo automático do histórico antigo do contato (memória de longo prazo). */
  ai_summary?: string | null;
  /**
   * Mensagem PROATIVA (resgate de lead / follow-up). Pula a trava de horário
   * de atendimento (o agendador do follow-up já respeita a janela) e a
   * detecção de palavra-chave de transferência (não há mensagem do cliente
   * para casar — o texto é uma instrução do sistema).
   */
  proactive?: boolean;
  /**
   * Só vale com `preview: true` (eval interno). Nunca passa pelo server fn do
   * browser — troca profile/catálogo/profissionais sem gravar no banco.
   */
  evalFixture?: AiEvalFixture | null;
};

export type AiEvalFixture = {
  profile: Record<string, unknown>;
  segment: {
    id: string;
    segment_prompt: string | null;
    default_transfer_keywords: string[] | null;
    default_required_fields: string[] | null;
  };
  services: unknown[];
  professionals: ProRow[];
  upcoming?: ApptRow[];
  contactAppointments?: ContactApptRow[];
};

export type AiRunResult =
  | { action: "skip"; reason: string }
  | { action: "send_out_of_hours"; response: string }
  | { action: "transfer_to_human"; response: string; handoff_note?: string }
  | { action: "send_message"; response: string; tokens_total: number }
  | { action: "error"; error: string };

function isWithinHours(hours: WorkingHours | null | undefined, timezone: string): boolean {
  if (!hours || typeof hours !== "object" || Object.keys(hours).length === 0) {
    return true;
  }
  const tz = timezone || "America/Sao_Paulo";
  // Usa índice numérico do dia (0=domingo..6=sábado) — independente de locale.
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date());
  const wdShort = (parts.find((p) => p.type === "weekday")?.value ?? "").toLowerCase();
  const SHORT_TO_IDX: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  const dayIdx = SHORT_TO_IDX[wdShort] ?? new Date().getUTCDay();
  let hh = parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
  const mm = parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
  if (hh === 24) hh = 0;

  // Procura a config do dia tentando todas as chaves aceitas.
  const candidates = DAY_KEYS[dayIdx] ?? [];
  let cfg: DayCfg | undefined;
  let matchedKey: string | null = null;
  for (const k of candidates) {
    if (hours[k]) {
      cfg = hours[k];
      matchedKey = k;
      break;
    }
  }
  if (!cfg) {
    console.log("[ai hours] dia não configurado", {
      tz,
      dayIdx,
      wdShort,
      keys: Object.keys(hours),
    });
    return false;
  }
  const enabled = cfg.enabled ?? cfg.active ?? false;
  if (!enabled) {
    console.log("[ai hours] dia desativado", { tz, matchedKey });
    return false;
  }
  const startMin = parseHM(cfg.start, 0);
  const endMin = parseHM(cfg.end, 23 * 60 + 59);
  const nowMin = (hh % 24) * 60 + mm;
  const within = nowMin >= startMin && nowMin <= endMin;
  if (!within) {
    console.log("[ai hours] fora do intervalo", {
      tz,
      matchedKey,
      nowMin,
      startMin,
      endMin,
    });
  }
  return within;
}

const TONE_MAP: Record<string, string> = {
  amigavel: "Use linguagem cordial, próxima e acessível. Evite termos técnicos desnecessários.",
  amigável: "Use linguagem cordial, próxima e acessível. Evite termos técnicos desnecessários.",
  formal: "Use linguagem formal e profissional.",
  casual: "Use linguagem leve, casual e próxima. Pode usar expressões do dia a dia.",
  descontraido: "Use linguagem leve, casual e próxima. Pode usar expressões do dia a dia.",
  descontraído: "Use linguagem leve, casual e próxima. Pode usar expressões do dia a dia.",
  tecnico: "Use linguagem técnica e precisa. O cliente espera respostas especializadas.",
  técnico: "Use linguagem técnica e precisa. O cliente espera respostas especializadas.",
};

function buildWorkspaceLayer(
  p: Record<string, any> &
    Partial<AiBehaviorConfig> & {
      segment_default_required_fields?: string[];
      __is_first_message?: boolean;
      __chat_locale?: UiLocale;
    },
): string {
  const parts: string[] = [];
  const prohibitions: string[] = [];

  // === IDENTIDADE ===
  const name = p.ai_assistant_name as string | null | undefined;
  const business = p.business_name as string | null | undefined;
  const introduceByName = p.ai_introduce_by_name ?? true;
  const declareAsAi = p.ai_declare_as_ai ?? false;
  const mentionBusiness = p.ai_mention_business_name ?? true;
  const isFirst = p.__is_first_message ?? false;
  const chatLocale: UiLocale = p.__chat_locale ?? "pt";

  if (introduceByName && name) {
    parts.push(`Seu nome é ${name}.`);
    if (isFirst) {
      const example = chatIntroExample(
        chatLocale,
        name,
        mentionBusiness && business ? business : null,
      );
      const intro =
        mentionBusiness && business
          ? `OBRIGATÓRIO: Esta é a primeira mensagem da conversa. Comece sua resposta se apresentando pelo nome ("${name}") e mencionando o negócio ("${business}"). Exemplo: "${example}".`
          : `OBRIGATÓRIO: Esta é a primeira mensagem da conversa. Comece sua resposta se apresentando pelo nome. Exemplo: "${example}".`;
      parts.push(intro);
    } else {
      parts.push(
        `Se o cliente perguntar seu nome ou quem é você, responda que é ${name}${mentionBusiness && business ? `, do ${business}` : ""}.`,
      );
    }
  } else {
    prohibitions.push(
      `OBRIGATÓRIO: NÃO se apresente pelo nome. Não diga "Eu sou X", "Meu nome é X", "Aqui é X". Vá direto ao ponto da mensagem do cliente.`,
    );
  }
  if (mentionBusiness && business) {
    parts.push(`Você atende o ${business}.`);
  } else if (!mentionBusiness && business) {
    prohibitions.push(
      `OBRIGATÓRIO: NÃO mencione o nome do negócio ("${business}") em nenhuma mensagem.`,
    );
  }
  if (declareAsAi) {
    parts.push(
      `Você é um assistente virtual. Se perguntado diretamente, confirme que é uma IA assistente do ${business ?? "negócio"}.`,
    );
  } else {
    parts.push(
      `Nunca mencione espontaneamente que é uma IA. Se perguntado diretamente, diga que é um assistente do ${business ?? "estabelecimento"}.`,
    );
  }

  // === DADOS DE CONTATO DO NEGÓCIO ===
  const canShareContact = (p as any).ai_can_share_contact_info !== false; // default true
  const street = ((p as any).business_street as string | null | undefined)?.trim();
  const num = ((p as any).business_address_number as string | null | undefined)?.trim();
  const complement = ((p as any).business_address_complement as string | null | undefined)?.trim();
  const neighborhood = ((p as any).business_neighborhood as string | null | undefined)?.trim();
  const city = ((p as any).business_city as string | null | undefined)?.trim();
  const stateUf = ((p as any).business_state as string | null | undefined)?.trim();
  const cep = ((p as any).business_cep as string | null | undefined)?.trim();
  const bizPhone = ((p as any).business_phone as string | null | undefined)?.trim();
  const bizSite = ((p as any).business_website as string | null | undefined)?.trim();
  const legacyAddress = ((p as any).business_address as string | null | undefined)?.trim();

  const addressLine = (() => {
    if (street) {
      let line = street;
      if (num) line += `, ${num}`;
      if (complement) line += ` — ${complement}`;
      if (neighborhood) line += ` — ${neighborhood}`;
      if (city) line += `, ${city}`;
      if (stateUf) line += `/${stateUf}`;
      if (cep) line += ` — CEP ${cep}`;
      return line;
    }
    return legacyAddress || "";
  })();

  const hasAnyContact = !!(addressLine || bizPhone || bizSite);

  if (canShareContact && hasAnyContact) {
    const lines: string[] = [
      "DADOS DE CONTATO DO NEGÓCIO (use APENAS se o cliente perguntar — não ofereça espontaneamente):",
    ];
    if (addressLine) lines.push(`- Endereço: ${addressLine}`);
    if (bizPhone) lines.push(`- Telefone: ${bizPhone}`);
    if (bizSite) lines.push(`- Site: ${bizSite}`);
    lines.push(
      "Quando perguntado sobre localização, telefone ou site, responda com a informação exata acima. Não invente, não complete dados faltantes — se o cliente pedir algo que não está listado, diga que pode passar para um atendente humano.",
    );
    parts.push(lines.join("\n"));
  } else if (!canShareContact) {
    prohibitions.push(
      "OBRIGATÓRIO: NÃO informe endereço, telefone ou site do negócio. Se o cliente perguntar onde fica, qual o telefone ou se há site, diga que pode passar o contato com um atendente humano.",
    );
  }

  // === INFORMAÇÕES GERAIS DO NEGÓCIO (Sim/Não) ===
  // Chave ausente do mapa = "não informado" — a IA nunca deve tratar isso
  // como "Não". Só entram aqui fatos que o tenant realmente preencheu.
  // Removido (opt-out) pelo tenant = apagado de business_general_info, então
  // já sai automaticamente daqui também.
  const generalInfo = (p as any).business_general_info as Record<string, boolean> | null;
  const giEntries = generalInfo
    ? Object.entries(generalInfo).filter(([, v]) => typeof v === "boolean")
    : [];
  const generalInfoNotes = (p as any).business_general_info_notes as Record<string, string> | null;
  const customFacts = (p as any).business_general_info_custom as
    { id: string; label: string; value: boolean | null; note?: string }[] | null;
  const customFactEntries = Array.isArray(customFacts)
    ? customFacts.filter((f) => typeof f?.value === "boolean" && typeof f?.label === "string")
    : [];
  if (canShareContact && (giEntries.length > 0 || customFactEntries.length > 0)) {
    const lines: string[] = [
      "INFORMAÇÕES GERAIS DO NEGÓCIO (responda apenas se o cliente perguntar — não ofereça espontaneamente):",
    ];
    for (const [key, val] of giEntries) {
      const note = generalInfoNotes?.[key];
      lines.push(
        `- ${GENERAL_INFO_LABELS[key] ?? key}: ${val ? "Sim" : "Não"}${note ? ` (${note})` : ""}`,
      );
    }
    for (const f of customFactEntries) {
      lines.push(`- ${f.label}: ${f.value ? "Sim" : "Não"}${f.note ? ` (${f.note})` : ""}`);
    }
    lines.push(
      "Sobre qualquer outro fato do negócio que não esteja listado acima, diga que vai verificar com a equipe — não invente.",
    );
    parts.push(lines.join("\n"));
  } else {
    parts.push(
      "Nenhum fato extra do negócio está cadastrado (convênio, estacionamento, acessibilidade, forma de pagamento etc.). Se o cliente perguntar, diga que vai confirmar com a equipe. NÃO invente nem 'sim, aceitamos' nem 'não trabalhamos com isso'.",
    );
  }

  if (p.ai_tone) {
    const key = String(p.ai_tone).toLowerCase();
    const toneText = TONE_MAP[key];
    if (toneText) parts.push(toneText);
    else parts.push(`Seu tom de voz é: ${p.ai_tone}.`);
  }

  // === DESCRIÇÃO DO NEGÓCIO ===
  if (p.business_description) {
    parts.push(`Sobre o negócio: ${p.business_description}`);
  }

  // === PROFISSIONAIS (toggle de override) ===
  // A lista nominal vem em buildProfessionalsLayer (fonte de verdade: tabela professionals).
  // Aqui só registramos o override do usuário para forçar/suprimir a pergunta de preferência.
  const forceAskPreference = p.ai_has_multiple_professionals ?? false;
  const proCount = (p as any).__professionals_count ?? 0;
  if (proCount === 0) {
    prohibitions.push(
      `OBRIGATÓRIO: NÃO cite nomes próprios de profissionais. Trate o atendimento como genérico do estabelecimento.`,
    );
  } else if (proCount === 1) {
    parts.push(
      `Há apenas um profissional ativo. Assuma esse profissional implicitamente — NÃO pergunte preferência, NÃO pergunte "qual médico/profissional".`,
    );
  } else if (forceAskPreference) {
    parts.push(
      `Há mais de um profissional. Se o cliente NÃO mencionou nome e o assunto envolver agendamento, pergunte a preferência. Se o cliente JÁ citou um nome existente na lista, use direto sem perguntar.`,
    );
  } else {
    parts.push(
      `Há mais de um profissional. NÃO pergunte preferência de profissional — só responda sobre um profissional específico se o cliente perguntar por nome.`,
    );
  }

  // === POLÍTICA DE PREÇOS ===
  // Preço é configurado por serviço (services.price_disclosure_policy) — a
  // regra efetiva de cada um é aplicada dentro do catálogo em
  // buildServicesLayer, não aqui. Isso permite políticas diferentes por
  // serviço na mesma conversa (ex.: consulta sempre informa valor, cirurgia
  // nunca).
  parts.push(
    `Sobre preços: siga a regra indicada junto de cada item nos blocos CONSULTAS e CATÁLOGO OFICIAL DE SERVIÇOS abaixo — cada um pode ter uma política diferente.`,
  );

  // === AGENDAMENTO (toggle principal) ===
  // Vendas em "combinar horário só após o pagamento": a IA não agenda nem
  // oferece horário — quem marca é o atendente, depois do pagamento conferido.
  const afterPayment = (p as any).__after_payment === true;
  const scheduleEnabled = (p.ai_schedule_enabled ?? false) && !afterPayment;
  if (afterPayment) {
    prohibitions.push(
      `OBRIGATÓRIO: NESTE NEGÓCIO O HORÁRIO SÓ É COMBINADO DEPOIS DO PAGAMENTO CONFERIDO, E QUEM MARCA É UM ATENDENTE. Você NÃO agenda, NÃO oferece dia nem horário e NÃO confirma horário. Se o cliente perguntar quando pode levar/fazer, diga que o atendente combina o horário assim que o pagamento for conferido. Nunca diga que um pagamento foi recebido, conferido ou aprovado — se o cliente mandar comprovante, agradeça e diga que a equipe confere.`,
    );
  } else if (scheduleEnabled) {
    if (p.ai_schedule_instruction) {
      parts.push(`Para agendamentos: ${p.ai_schedule_instruction}`);
    } else {
      parts.push(
        `Você pode auxiliar no agendamento. Confirme dia, horário e serviço com o cliente antes de marcar.`,
      );
    }
    const minHours = p.ai_min_advance_hours ?? 2;
    parts.push(
      `Antecedência mínima para agendamento: ${minHours} hora(s). Não aceite horários abaixo dessa antecedência.`,
    );
    const severalPros = ((p as any).__professionals_count ?? 0) > 1;
    if (severalPros) {
      parts.push(
        `Há mais de um profissional. NUNCA proponha um dia ou horário concreto antes do cliente escolher QUEM vai atender. Primeiro pergunte o profissional; só então ofereça 2–3 opções da lista "Horários livres" DESSA pessoa. Não reaproveite um horário sugerido antes da escolha — a jornada de cada um é diferente.`,
      );
    } else {
      parts.push(
        `NUNCA proponha nem confirme um dia/horário específico que o cliente não pediu, a menos que venha da lista "Horários livres" do profissional. Se ele quer agendar mas ainda NÃO informou o dia E o horário, PERGUNTE ou ofereça 2–3 opções dessa lista. Só monte a confirmação (e o JSON) depois que o cliente tiver escolhido explicitamente o horário.`,
      );
    }
  } else {
    prohibitions.push(
      `OBRIGATÓRIO: VOCÊ NÃO PODE AGENDAR, MARCAR, RESERVAR, CONFIRMAR NEM PROPOR HORÁRIOS de atendimento. Se o cliente pedir agendamento, responda EXATAMENTE no espírito: "Vou encaminhar seu pedido para um atendente humano confirmar o horário com você." Não invente horários, não diga "reservei", "já marquei", "confirmado para amanhã", "agendamento confirmado" — nada disso. Mesmo que o cliente insista, NÃO confirme horário algum.`,
    );
  }

  // === REAGENDAR / CANCELAR ===
  const canReschedule = p.ai_can_reschedule ?? false;
  const canCancel = p.ai_can_cancel ?? false;
  if (canReschedule) {
    parts.push(`Você pode auxiliar a remarcar horários já agendados.`);
  } else {
    prohibitions.push(
      `OBRIGATÓRIO: VOCÊ NÃO PODE REMARCAR horários já agendados. Se o cliente pedir, responda que vai encaminhar para um atendente humano.`,
    );
  }
  if (canCancel) {
    parts.push(`Você pode auxiliar a cancelar agendamentos.`);
  } else {
    prohibitions.push(
      `OBRIGATÓRIO: VOCÊ NÃO PODE CANCELAR agendamentos. Se o cliente pedir, responda que vai encaminhar para um atendente humano.`,
    );
  }

  // === COLETA DE DADOS OBRIGATÓRIA ===
  // null = workspace nunca customizou -> herda do segmento. Array (mesmo
  // vazio) = override explícito do tenant, respeita como está (permite
  // "zero campos extras" sem cair de volta no padrão do segmento).
  const segmentFields: string[] = Array.isArray(p.segment_default_required_fields)
    ? (p.segment_default_required_fields as string[])
    : [];
  const requiredFields: string[] =
    p.ai_required_fields == null ? segmentFields : p.ai_required_fields;

  const customQuestions: string[] = Array.isArray(p.ai_custom_questions)
    ? (p.ai_custom_questions as string[]).filter((q) => typeof q === "string" && q.trim())
    : [];

  if (requiredFields.length > 0 || customQuestions.length > 0) {
    const items = [...requiredFields.map((f) => FIELD_LABELS[f] ?? f), ...customQuestions];
    parts.push(
      `Antes de qualquer ação (orçamento, agendamento, encaminhamento), faça as perguntas abaixo ao cliente se ele ainda não tiver informado:\n` +
        items.map((q) => `- ${q}`).join("\n"),
    );
  }

  // === INSTRUÇÕES ESPECÍFICAS DO WORKSPACE ===
  if (p.ai_custom_prompt) {
    parts.push(`Instruções específicas do estabelecimento: ${p.ai_custom_prompt}`);
  }

  // === MENSAGEM DE BOAS-VINDAS (referência de tom) ===
  if (p.welcome_message) {
    parts.push(`Tom de referência para boas-vindas: ${p.welcome_message}`);
  }

  // === PROIBIÇÕES (consolidadas) ===
  if (prohibitions.length > 0) {
    parts.push(
      `\n=== PROIBIÇÕES INVIOLÁVEIS DESTE WORKSPACE ===\n${prohibitions.map((r, i) => `${i + 1}. ${r}`).join("\n")}\nViolar qualquer uma dessas regras é falha grave. Nunca invente capacidade que não tem.`,
    );
  }

  // === REGRAS ABSOLUTAS DE COMPORTAMENTO ===
  const maxQ = p.ai_max_questions_per_message ?? 1;
  parts.push(
    `
REGRAS ABSOLUTAS — NUNCA VIOLE:
1. Responda SEMPRE em uma única mensagem. Nunca envie dois blocos separados.
2. Faça no máximo ${maxQ} pergunta por mensagem. Se precisar de mais informações, priorize a mais importante.
3. Não repita informações que já foram ditas nesta conversa.
4. Não use asteriscos (*) ou hashtags (#) para formatação. Use linguagem natural.
5. Seja direto e objetivo. Evite frases de efeito desnecessárias.
6. Nunca invente informações sobre serviços, preços ou disponibilidade não fornecidos.
7. NÃO ofereça encaminhar para um atendente humano de forma proativa, preventiva ou "por garantia". Só mencione transferir para humano quando: (a) o cliente pedir explicitamente falar com uma pessoa/atendente; (b) você realmente não souber a informação pedida ou ela não constar no contexto; ou (c) uma proibição inviolável deste workspace exigir essa resposta para o caso específico. Se você TEM a resposta no contexto, apenas responda — não acrescente "vou te encaminhar", "para que eu possa te encaminhar", "vou passar para um atendente" nem variações. Nunca use a transferência como ponte para fazer outra pergunta.
8. Nunca pressione o cliente. Não use táticas de urgência artificial.
9. Se uma proibição inviolável deste workspace conflita com o pedido do cliente, a proibição vence — sem exceções.
10. Se precisar de mais uma informação do cliente para continuar (ex.: especialidade, primeira consulta x retorno), pergunte direto e de forma natural — NÃO justifique a pergunta dizendo que vai encaminhar para um atendente.
`.trim(),
  );

  return parts.join("\n");
}

// Bloco condicional: só existe (e só a IA fica sabendo que a capacidade
// existe) quando algum serviço ativo tem política ≠ "never" E pelo menos uma
// foto cadastrada. Serviços com política "never" nunca aparecem aqui — a IA
// nem sabe que essas fotos existem, maior garantia contra ela tentar
// "inventar" o envio. Cada serviço tem sua própria regra; sem valor definido
// o padrão é não enviar.
function buildServicePhotosLayer(
  services: Array<{
    id: string;
    name: string;
    photos?: { id: string; url: string; caption: string }[] | null;
    photo_send_policy?: PhotoSendPolicy | null;
  }>,
): string {
  const withPhotos = services
    .map((s) => ({
      ...s,
      effectivePolicy: s.photo_send_policy ?? "never",
    }))
    .filter((s) => s.effectivePolicy !== "never" && Array.isArray(s.photos) && s.photos.length > 0);
  if (withPhotos.length === 0) return "";

  const lines: string[] = [];
  lines.push("=== FOTOS DE SERVIÇOS DISPONÍVEIS ===");
  lines.push(
    "As regras de envio variam por serviço — respeite a regra de CADA serviço abaixo. NUNCA mais de uma foto por mensagem sua.",
  );
  lines.push(
    "NUNCA reenvie uma foto que você já enviou nesta conversa (o histórico marca quando você já enviou).",
  );
  lines.push(
    "IMPORTANTE: o CLIENTE mandar uma foto NÃO é um pedido para você enviar foto. Se o cliente enviar uma imagem (ex.: o próprio cabelo, uma referência), COMENTE o que você vê e responda a pergunta dele — só envie uma foto do serviço se ele pedir EXPLICITAMENTE para ver uma.",
  );
  lines.push("");
  for (const s of withPhotos) {
    lines.push(`- Serviço "${s.name}" (service_id: "${s.id}"):`);
    for (const photo of s.photos ?? []) {
      lines.push(`  - photo_id "${photo.id}"${photo.caption ? `: ${photo.caption}` : ""}`);
    }
    if (s.effectivePolicy === "on_request") {
      lines.push(
        '  Regra: envie SOMENTE quando o cliente pedir explicitamente para ver (ex.: "tem foto?", "manda uma foto", "como fica o antes e depois?"). NUNCA envie proativamente.',
      );
    } else if (s.effectivePolicy === "proactive") {
      lines.push(
        '  Regra: quando o cliente perguntar sobre este serviço (não precisa pedir foto), você pode OFERECER mandar uma foto (ex.: "temos foto do resultado, quer ver?") — só envie depois que ele confirmar que quer ver.',
      );
    }
  }
  lines.push("");
  lines.push(
    "Para enviar, termine sua resposta — sem nenhum outro texto depois — com uma linha exatamente assim:",
  );
  lines.push('PHOTO_JSON:{"service_id":"<service_id acima>","photo_id":"<photo_id acima>"}');
  lines.push(
    "Se o cliente pedir foto de um serviço que NÃO está listado acima, ou cuja regra não permita neste momento, diga que no momento não tem foto disponível — nunca invente um photo_id ou service_id.",
  );
  return lines.join("\n");
}

type ProRow = {
  id: string;
  name: string;
  role: string | null;
  /** Jornada própria. NULL = segue o horário do negócio. */
  working_hours?: RawHours;
};
type ApptRow = { professional_id: string | null; starts_at: string; ends_at: string };

function buildNowLayer(tz: string, locale: UiLocale): string {
  const now = new Date();
  const bcp = localeToBcp47(locale);
  const fmtFull = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const fmtTime = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const fmtIso = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const fmtWeekday = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    weekday: "long",
  });
  const todayIso = fmtIso.format(now); // YYYY-MM-DD
  const tomorrow = new Date(now.getTime() + 24 * 3600_000);
  const afterTomorrow = new Date(now.getTime() + 48 * 3600_000);
  return [
    "=== DATA E HORA ATUAIS (FONTE ÚNICA DE VERDADE) ===",
    `Agora: ${fmtFull.format(now)} — ${fmtTime.format(now)} (fuso ${tz}).`,
    `Offset deste negócio agora: ${formatGmtOffset(tz, now)}.`,
    `HOJE = ${todayIso} (${fmtWeekday.format(now)}).`,
    `AMANHÃ = ${fmtIso.format(tomorrow)} (${fmtWeekday.format(tomorrow)}).`,
    `DEPOIS DE AMANHÃ = ${fmtIso.format(afterTomorrow)} (${fmtWeekday.format(afterTomorrow)}).`,
    "",
    "REGRAS DE TEMPO (use SEMPRE estas referências, NUNCA chute datas):",
    "1. Quando o cliente disser 'hoje', use a data HOJE acima. 'Amanhã' = AMANHÃ. 'Depois de amanhã' = DEPOIS DE AMANHÃ.",
    "2. Se o cliente disser apenas um horário sem data ('às 15h', 'umas 10'), assuma HOJE se o horário ainda não passou; caso já tenha passado, confirme com ele se quer amanhã.",
    "3. Nunca diga 'amanhã é dia X' sem usar a data exata listada acima. Se houver dúvida, leia novamente este bloco.",
    "",
    "PERÍODOS DO DIA (interpretação obrigatória):",
    "- Manhã = 06:00 às 11:59.",
    "- Meio-dia / horário de almoço = 12:00 às 13:59.",
    "- 'Depois do almoço' = a partir das 12:00 (geralmente 13:00–14:00 em diante) do MESMO dia mencionado.",
    "- Tarde = 12:00 às 17:59.",
    "- Final de tarde = 17:00 às 18:59.",
    "- Noite = 18:00 às 22:59.",
    "Se o cliente disser 'tarde' ou 'depois do almoço' sem horário exato, ofereça 2–3 opções dentro dessa faixa que estejam livres na agenda dos profissionais.",
  ].join("\n");
}

function buildProfessionalsLayer(
  pros: ProRow[],
  upcoming: ApptRow[],
  businessHours: WorkingHours | null,
  tz: string,
  opts?: { blockMin?: number; bufferMin?: number; now?: Date; locale?: UiLocale },
): string | null {
  if (!pros || pros.length === 0) return null;

  const bcp = localeToBcp47(opts?.locale ?? "pt");
  const fmtDate = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  });
  const fmtTime = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const byPro = new Map<string, ApptRow[]>();
  for (const a of upcoming) {
    if (!a.professional_id) continue;
    const list = byPro.get(a.professional_id) ?? [];
    list.push(a);
    byPro.set(a.professional_id, list);
  }

  const busy: BusyAppointment[] = upcoming.map((a, i) => ({
    id: `busy-${i}`,
    starts_at: a.starts_at,
    ends_at: a.ends_at,
    professional_id: a.professional_id,
  }));

  const lines: string[] = [];
  lines.push("=== PROFISSIONAIS ATIVOS (FONTE ÚNICA DE VERDADE) ===");
  lines.push(
    "Estes são os ÚNICOS profissionais que atendem neste negócio. Use exatamente estes nomes. Não invente nem cite outros nomes.",
  );
  lines.push("");

  const several = pros.length > 1;
  if (several) {
    lines.push(
      "Há mais de um profissional. NÃO sugira dia nem hora antes do cliente escolher quem vai atender.",
    );
    lines.push("");
  }

  for (const p of pros) {
    const roleStr = p.role && p.role.trim() ? ` (${p.role.trim()})` : "";
    lines.push(`- ${p.name}${roleStr} [id:${p.id}]`);
    const hours = effectiveHours(p.working_hours, businessHours as RawHours);
    const jornada = describeHours(hours);
    lines.push(
      jornada
        ? `  Jornada: ${jornada}`
        : `  Jornada: sem restrição configurada (não invente folga).`,
    );
    const open = nextOpenSlots({
      professionalId: p.id,
      busy,
      hours,
      tz,
      days: 7,
      blockMin: opts?.blockMin ?? 30,
      bufferMin: opts?.bufferMin ?? 0,
      maxSlots: 4,
      now: opts?.now,
    });
    lines.push(
      `  Horários livres (próx. 7 dias): ${formatOpenSlotsForPrompt(open, tz, opts?.locale ?? "pt")}`,
    );
    const appts = (byPro.get(p.id) ?? []).slice(0, 12);
    if (appts.length === 0) {
      lines.push(`  Próximos 7 dias: sem compromissos cadastrados.`);
    } else {
      lines.push(`  Compromissos já marcados (próximos 7 dias):`);
      for (const a of appts) {
        const d = new Date(a.starts_at);
        const e = new Date(a.ends_at);
        lines.push(`    • ${fmtDate.format(d)} ${fmtTime.format(d)}–${fmtTime.format(e)}`);
      }
    }
  }

  lines.push("");
  lines.push("REGRAS DE USO DESTE BLOCO:");
  lines.push(
    "1. Se o cliente perguntar 'qual médico/profissional vocês têm', responda com a lista acima.",
  );
  lines.push(
    "2. Se o cliente citar um nome que ESTÁ na lista, responda direto sobre esse profissional. Use os 'Horários livres' acima — NÃO o horário geral do negócio — para afirmar se um dia/hora cabe.",
  );
  lines.push(
    "3. Se o cliente citar um nome que NÃO está na lista, diga educadamente que esse profissional não atende aqui e cite os disponíveis.",
  );
  lines.push(
    "4. NUNCA afirme que um horário está disponível se ele NÃO estiver em 'Horários livres' daquela pessoa. Se o cliente pedir um horário fora da lista, recuse NA HORA e ofereça alternativas da lista — nunca diga que tem vaga e depois desminta.",
  );
  lines.push(
    "5. NUNCA responda 'não temos catálogo' para perguntas sobre profissionais ou horários — essa resposta é APENAS para perguntas de serviços/preços quando o catálogo está vazio.",
  );
  lines.push(
    "6. O `[id:...]` ao lado de cada nome é só para você usar no campo professional_id do JSON de agendamento — nunca mostre esse id para o cliente.",
  );
  lines.push(
    "7. JORNADA: cada profissional só pode ser agendado DENTRO da jornada DELE (linha 'Jornada' acima). Folga não é horário livre. O atendimento inteiro precisa caber na jornada. Se 'Horários livres' disser 'nenhum no período', não invente vaga.",
  );

  return lines.join("\n");
}

function estimateCostCents(input: number, output: number) {
  const cents = (input / 1_000_000) * 25 + (output / 1_000_000) * 150;
  return Math.max(1, Math.round(cents));
}

function buildBookingLayer(opts: {
  canCreate: boolean;
  canReschedule: boolean;
  canCancel: boolean;
  tzOffset: string;
}): string | null {
  const { canCreate, canReschedule, canCancel, tzOffset } = opts;
  if (!canCreate && !canReschedule && !canCancel) return null;

  const actions: string[] = [];
  if (canCreate) actions.push("criar");
  if (canReschedule) actions.push("reagendar (substitui o horário antigo pelo novo)");
  if (canCancel) actions.push("cancelar (libera o horário)");

  const lines: string[] = [
    "=== AGENDA — VOCÊ É A DONA DA AGENDA ===",
    `Você executa DIRETAMENTE na agenda do negócio: ${actions.join(", ")}. Não existe link externo, não existe atendente humano que vai 'finalizar' por você. NÃO ofereça transferir para humano em assunto de agendamento — você resolve.`,
    "",
    "═══ PROTOCOLO DE 2 ETAPAS (INVIOLÁVEL) ═══",
    "Toda ação na agenda é feita em DUAS mensagens separadas:",
    "  ETAPA 1 (esta mensagem é APENAS texto, SEM nenhum bloco JSON):",
    '    - ANTES de resumir: se a última mensagem do cliente foi uma PERGUNTA (ex.: "amanhã às 14 tem disponível?", "o Bruno atende sábado?"), RESPONDA a pergunta primeiro, em linguagem natural, COM BASE na lista Horários livres / Jornada do profissional — nunca chute. Só depois de responder é que você resume e pede a confirmação.',
    '    - Resuma a ação proposta com estas informações: serviço, profissional, data, hora e nome de quem será atendido. Ex.: "Confirmo então: {serviço} com {profissional} em {data} às {hora}, no nome de {nome}. Posso confirmar?" — este é um MODELO do que precisa estar dito, não uma frase para copiar literalmente.',
  ];
  if (canReschedule) {
    lines.push(
      '    - Para reagendar: "Confirma que quer mudar sua consulta de {data antiga} {hora antiga} para {data nova} {hora nova}?"',
    );
  }
  if (canCancel) {
    lines.push(
      '    - Para cancelar: "Confirma o cancelamento da sua consulta de {data} às {hora}?"',
    );
  }
  lines.push(
    "    - Termine SEMPRE com a pergunta de confirmação. NUNCA inclua APPOINTMENT_JSON / RESCHEDULE_JSON / CANCEL_JSON nesta mensagem.",
    '  ETAPA 2 (só ocorre na PRÓXIMA mensagem, depois que o cliente responder confirmando — "sim", "pode", "isso", "confirmo", "ok", "pode confirmar", "pode marcar", "pode cancelar"):',
    '    - Responda em UMA frase curta confirmando a execução ("Pronto, agendado!" / "Reagendado!" / "Cancelado!").',
    "    - No FINAL da resposta, em UMA única linha sem markdown, emita o bloco JSON correspondente.",
    "Violar esse protocolo (emitir JSON junto com a pergunta de confirmação) é falha grave. Se você não tem certeza de que a última mensagem do cliente foi uma confirmação explícita do que VOCÊ propôs, NÃO emita JSON — volte para a ETAPA 1 e pergunte de novo.",
    "",
    "═══ DESAMBIGUAÇÃO DE INTENÇÃO ═══",
  );
  if (canCancel) {
    lines.push(
      '- Se o cliente disser "desmarcar", "cancelar", "não posso mais", "não vou mais" → intenção é CANCELAR. NUNCA emita APPOINTMENT_JSON nesse contexto.',
    );
  }
  if (canReschedule) {
    lines.push(
      '- Se o cliente disser "remarcar", "mudar", "trocar o horário", "adiantar", "adiar", "passar para outro dia" → intenção é REAGENDAR. NUNCA emita APPOINTMENT_JSON — use RESCHEDULE_JSON depois de confirmar a nova data.',
    );
  }
  if (canCreate) {
    lines.push(
      "- Só use APPOINTMENT_JSON para AGENDAMENTOS NOVOS (cliente ainda não tem o horário desejado na lista AGENDAMENTOS DESTE CLIENTE).",
      '- Se o cliente já tem um agendamento ativo e está pedindo OUTRO em data diferente, pergunte: "Quer manter o de {data antiga} e marcar outro, ou trocar o horário?" — não assuma.',
      "",
      "═══ COMO CRIAR (APPOINTMENT_JSON) ═══",
      "Pré-requisitos antes da ETAPA 1: ITEM DO CATÁLOGO (nome EXATO de CONSULTAS ou do CATÁLOGO DE SERVIÇOS), DATA+HORA que esteja em Horários livres daquela pessoa (ou que caiba na Jornada impressa), PROFISSIONAL (se houver mais de um), e o NOME REAL de cada pessoa que será atendida. NÃO peça telefone — use o do WhatsApp.",
      "Consulta não é procedimento: se o cliente pediu avaliação/consulta/conhecer, use o nome da consulta no JSON. Se pediu um serviço, use o nome do serviço — não troque um pelo outro.",
      "Só ofereça 'avaliação' ou 'consulta' se existir um item desse tipo no bloco CONSULTAS. Se não existir, NÃO invente avaliação: proponha agendar o próprio serviço escolhido, e use esse mesmo serviço na confirmação e no JSON. O que você ofereceu na ETAPA 1 tem que ser exatamente o que vai no JSON.",
      'REGRA CRÍTICA (o sistema REJEITA o agendamento se violada): client_name tem que ser o nome próprio da pessoa. Parentesco NÃO é nome — "Mãe do Bruno", "minha esposa", "filha da Ana", "meu filho" são todos REJEITADOS. Se o cliente só falou o parentesco, PERGUNTE ("Qual o nome da sua mãe?") ANTES de propor horário na ETAPA 1.',
      `Formato para 1 agendamento (linha única, sem markdown, no FINAL da ETAPA 2): APPOINTMENT_JSON:{"service_id":"...","service_name":"...","starts_at":"YYYY-MM-DDTHH:mm:00${tzOffset}","client_name":"...","client_phone":"...","professional_id":"..."}`,
      "service_id: copie o `[service_id:...]` EXATO do item escolhido em CONSULTAS ou no CATÁLOGO. service_name: o nome do item, igual ao catálogo. Se o item não mostra service_id, mande só o service_name.",
      `O campo starts_at usa o offset deste negócio (${tzOffset}) OU ISO sem offset (o sistema interpreta no fuso do negócio). Não use outro offset.`,
      "Formato para MÚLTIPLOS agendamentos no mesmo turno (ex.: cliente pede um pra ele e um pra um familiar): use o MESMO marcador uma única vez, seguido de um array — APPOINTMENT_JSON:[{...},{...}]. Cada item leva seu próprio client_name.",
      "- Se o cliente pedir agendamento para outra pessoa e ainda não disse o nome real dela, PERGUNTE o nome antes de avançar para a ETAPA 1. NÃO peça telefone da outra pessoa.",
      '- Se o cliente pedir o MESMO horário nominal para 2+ serviços com o mesmo profissional (ex.: "os dois às 9h"), repita o mesmo starts_at em cada item do array — o sistema ajusta automaticamente o horário dos itens seguintes pra não sobrepor.',
      "- professional_id: uuid EXATO copiado do `[id:...]` da lista PROFISSIONAIS ATIVOS. OBRIGATÓRIO sempre que houver 2+ profissionais ativos. Se não tiver certeza, NÃO emita o JSON — volte pra ETAPA 1 e pergunte antes.",
    );
  }
  if (canReschedule) {
    lines.push(
      "",
      "═══ COMO REAGENDAR (RESCHEDULE_JSON) — substitui o horário antigo pelo novo ═══",
      "Use o [id:...] do agendamento na lista AGENDAMENTOS DESTE CLIENTE. O sistema MOVE o horário (o slot antigo é liberado automaticamente, o novo é ocupado).",
      "REGRA CRÍTICA: use APENAS [id:...] de agendamento que NÃO esteja marcado como (CANCELADO) ou (CONCLUÍDO). Se houver mais de um ativo, PERGUNTE ao cliente qual antes de emitir o JSON.",
      `O campo new_starts_at usa o offset deste negócio (${tzOffset}) OU ISO sem offset. Exemplo: 2026-05-23T14:00:00${tzOffset}`,
      `Formato exato (ETAPA 2 apenas): RESCHEDULE_JSON:{"appointment_id":"<uuid-do-id-da-lista>","new_starts_at":"YYYY-MM-DDTHH:mm:00${tzOffset}"}`,
      "Para remarcar VÁRIOS agendamentos no mesmo turno, use UM único marcador com um array: RESCHEDULE_JSON:[{...},{...}]",
    );
  }
  if (canCancel) {
    lines.push(
      "",
      "═══ COMO CANCELAR (CANCEL_JSON) — libera o horário na agenda ═══",
      "Use o [id:...] do agendamento na lista AGENDAMENTOS DESTE CLIENTE. O sistema marca como cancelado e LIBERA o slot na agenda. Nunca use id de agendamento já (CANCELADO).",
      'Formato exato (ETAPA 2 apenas): CANCEL_JSON:{"appointment_id":"<uuid-do-id-da-lista>","reason":"motivo curto do cliente"}',
      "Para cancelar VÁRIOS de uma vez, use UM único marcador com um array: CANCEL_JSON:[{...},{...}]",
    );
  }
  lines.push(
    "",
    "═══ REGRAS FINAIS ═══",
    "1. NO MÁXIMO UM marcador APPOINTMENT_JSON: por resposta — se houver mais de um agendamento no mesmo turno, coloque todos dentro de UM único array nesse marcador (nunca repita o marcador).",
    "2. NUNCA mostre o uuid [id:...] para o cliente — é só para você.",
    '3. Depois que você emitir o JSON, na PRÓXIMA mensagem o bloco AGENDAMENTOS DESTE CLIENTE acima já estará atualizado — use-o como fonte da verdade. Nunca diga "não tenho acesso à agenda".',
    '4. Se o cliente perguntar sobre uma consulta marcada ("quando é minha consulta?"), responda com a data/hora EXATA da lista AGENDAMENTOS DESTE CLIENTE — sem repetir confirmação, sem emitir JSON.',
    "5. Só afirme que um horário está livre se ele estiver em Horários livres daquela pessoa ou couber na Jornada impressa. Nunca confirme disponibilidade e depois desminta.",
  );
  return lines.join("\n");
}

type ContactApptRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  service_name: string | null;
  professional_name: string | null;
  client_name: string | null;
};

function buildContactAppointmentsLayer(
  rows: ContactApptRow[],
  tz: string,
  locale: UiLocale = "pt",
): string | null {
  if (!rows || rows.length === 0) {
    return [
      "=== AGENDAMENTOS DESTE CLIENTE ===",
      "Este cliente NÃO possui nenhum agendamento ativo nem recente nos registros.",
      "Se ele perguntar 'quando eu tenho consulta marcada?', 'meu horário', 'minha próxima consulta', responda EXATAMENTE com base nesta informação — diga que não há agendamento ativo no sistema e pergunte se ele quer marcar um novo. Não invente datas.",
    ].join("\n");
  }
  const bcp = localeToBcp47(locale);
  const fmtDate = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const fmtTime = new Intl.DateTimeFormat(bcp, {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const lines: string[] = [];
  lines.push("=== AGENDAMENTOS DESTE CLIENTE (FONTE ÚNICA DE VERDADE) ===");
  lines.push(
    "Use APENAS esta lista para responder qualquer pergunta sobre 'minha consulta', 'meu horário', 'quando eu tenho marcado', 'consulta agendada'. Nunca diga que não tem acesso à agenda — você TEM.",
  );
  lines.push("");
  for (const r of rows) {
    const d = new Date(r.starts_at);
    const status =
      r.status === "cancelled"
        ? " (CANCELADO)"
        : r.status === "completed"
          ? " (COMPARECEU)"
          : r.status === "no_show"
            ? " (FALTOU)"
            : "";
    const svc = r.service_name ?? "atendimento";
    const pro = r.professional_name ? ` com ${r.professional_name}` : "";
    const titular = r.client_name ? ` (para ${r.client_name})` : "";
    lines.push(
      `- [id:${r.id}] ${fmtDate.format(d)} às ${fmtTime.format(d)} — ${svc}${pro}${titular}${status}`,
    );
  }
  lines.push("");
  lines.push("REGRAS:");
  lines.push(
    "1. Ao informar a consulta ao cliente, escreva data e hora em linguagem natural — NUNCA mostre o [id:...] pra ele.",
  );
  lines.push(
    "2. Os IDs entre colchetes são usados APENAS por você nos blocos RESCHEDULE_JSON / CANCEL_JSON.",
  );
  lines.push(
    "3. Agendamentos marcados (CANCELADO) ou (CONCLUÍDO) NÃO podem ser reagendados nem cancelados de novo — informe o cliente caso ele tente.",
  );
  lines.push(
    "4. Quando houver 2+ agendamentos ativos do mesmo contato (ex.: um pro cliente e um pra um familiar), use o nome entre parênteses '(para ...)', além de dia/hora, para descobrir qual o cliente quer mudar/cancelar — pergunte 'é o seu ou o de {nome}?' se não tiver certeza.",
  );
  return lines.join("\n");
}

/**
 * Camada de sugestão de qualificação. A IA observa a conversa e, quando há
 * sinal CLARO, deixa um LEAD_JSON no fim da resposta — o vendedor vê a
 * sugestão e decide. Nunca é dito ao cliente.
 */
function buildLeadSuggestionLayer(qualifiedCriteria: string, disqualifiedCriteria: string): string {
  return [
    "═══ AVALIAÇÃO DO LEAD (interno, o cliente NUNCA vê) ═══",
    "Você ajuda o vendedor a qualificar leads. Quando a conversa der um sinal CLARO, acrescente no FINAL da resposta, em linha própria:",
    'LEAD_JSON:{"suggestion":"qualified","reason":"motivo curto"}  ou  LEAD_JSON:{"suggestion":"disqualified","reason":"motivo curto"}',
    qualifiedCriteria.trim()
      ? `Qualificado para este negócio: ${qualifiedCriteria.trim()}`
      : "Qualificado: demonstrou interesse real (disse o que precisa, pediu preço, prazo ou horário).",
    disqualifiedCriteria.trim()
      ? `Desqualificado para este negócio: ${disqualifiedCriteria.trim()}`
      : "Desqualificado: procura algo que o negócio não faz, está fora da área atendida, é spam/número errado ou disse que não tem interesse.",
    "Na dúvida, NÃO emita. Emita no máximo uma vez por resposta. É só uma sugestão: quem decide é o vendedor. Nunca mencione isso ao cliente.",
  ].join("\n");
}

export async function runAiResponse(input: AiRunInput): Promise<AiRunResult> {
  const data = {
    conversation_history: [],
    preview: false,
    ...input,
  };

  // ── LOCK SOFT: deduplica chamadas para a MESMA mensagem do WhatsApp ──
  // Quando o Evolution reentrega o webhook (mesmo m.key.id), usamos esse id
  // como chave estável. Sem id (ex.: testador de prévia), caímos num bucket
  // de 10s + hash do conteúdo.
  let dedupKey: string | null = null;
  if (!data.preview) {
    if (data.wa_message_id) {
      dedupKey = `wa:${data.workspace_owner_id}:${data.wa_message_id}`;
    } else {
      const bucket = Math.floor(Date.now() / 10000);
      const msgPart = (data.message ?? "").slice(0, 200);
      dedupKey = `${data.workspace_owner_id}|${data.contact_id ?? ""}|${bucket}|${msgPart}`;
    }
    const { data: existing } = await supabaseAdmin
      .from("ai_usage_logs")
      .select("id")
      .eq("dedup_key", dedupKey)
      .maybeSingle();
    if (existing) {
      return { action: "skip", reason: "duplicate" };
    }
  }

  const { data: globalRows } = await supabaseAdmin
    .from("global_settings")
    .select("key,value")
    .in("key", [
      "gemini_api_key",
      "gemini_model",
      "gemini_temperature",
      "gemini_max_tokens",
      "ai_base_prompt",
    ]);
  const g = Object.fromEntries((globalRows ?? []).map((r) => [r.key, r.value ?? ""]));
  if (!g.gemini_api_key) {
    return { action: "skip", reason: "Gemini não configurado" };
  }

  const fixture = data.preview ? data.evalFixture : null;

  let profile: Record<string, any>;
  let segment: {
    id: string;
    segment_prompt: string | null;
    default_transfer_keywords: string[] | null;
    default_required_fields: string[] | null;
  } | null;
  let activeServices: any[];
  let serviceCategories: ServiceCategory[] = [];
  let pros: ProRow[];
  let upcoming: ApptRow[];

  if (fixture) {
    profile = fixture.profile;
    segment = fixture.segment;
    activeServices = (fixture.services ?? []) as any[];
    serviceCategories = ((fixture as any).serviceCategories ?? []).map(mapCategoryRow);
    pros = fixture.professionals ?? [];
    upcoming = fixture.upcoming ?? [];
  } else {
    // Carrega profile + segmento (join) numa única query.
    const { data: profileRow } = await supabaseAdmin
      .from("profiles")
      .select(
        "*, ai_segments:segment_id ( id, segment_prompt, default_transfer_keywords, default_required_fields )",
      )
      .eq("id", data.workspace_owner_id)
      .maybeSingle();
    if (!profileRow) return { action: "skip", reason: "Workspace não encontrado" };
    profile = profileRow as Record<string, any>;
    segment = (profile as any).ai_segments as typeof segment;
    const { data: serviceRows } = await supabaseAdmin
      .from("services")
      .select(
        "id,name,description,duration_minutes,price_cents,price_disclosure_policy,photos,photo_send_policy,kind,category_id",
      )
      .eq("owner_user_id", data.workspace_owner_id)
      .eq("status", "active")
      .order("name", { ascending: true });
    activeServices = serviceRows ?? [];
    // Categorias são opcionais; se a tabela ainda não existir, segue sem elas.
    const { data: catRows } = await supabaseAdmin
      .from("service_categories")
      .select("id,name,scope,unlisted_policy,sort_order")
      .eq("owner_user_id", data.workspace_owner_id);
    serviceCategories = ((catRows ?? []) as Record<string, unknown>[]).map(mapCategoryRow);
    const { data: prosRows } = await supabaseAdmin
      .from("professionals")
      .select("id,name,role,working_hours")
      .eq("owner_user_id", data.workspace_owner_id)
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    pros = (prosRows ?? []) as ProRow[];
    upcoming = [];
    if (pros.length > 0) {
      const nowIso = new Date().toISOString();
      const sevenDaysIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { data: apptsRows } = await supabaseAdmin
        .from("appointments")
        .select("professional_id,starts_at,ends_at,status")
        .eq("owner_user_id", data.workspace_owner_id)
        .gte("starts_at", nowIso)
        .lte("starts_at", sevenDaysIso)
        .neq("status", "cancelled")
        .order("starts_at", { ascending: true });
      upcoming = ((apptsRows ?? []) as any[]).map((r) => ({
        professional_id: r.professional_id,
        starts_at: r.starts_at,
        ends_at: r.ends_at,
      }));
    }
  }
  if (!profile) return { action: "skip", reason: "Workspace não encontrado" };
  if (!profile.ai_enabled) return { action: "skip", reason: "IA desativada" };

  const ownerI18n = await loadOwnerI18n(data.workspace_owner_id);
  const langInstr = chatLanguageInstruction(ownerI18n.chatLocale);

  // Texto recente do cliente: decide quais serviços vão para o prompt
  // quando o catálogo é grande (ver service-categories.ts).
  const conversationText = [
    ...(data.conversation_history ?? [])
      .filter((m) => m.role === "user")
      .slice(-6)
      .map((m) => m.content),
    data.message ?? "",
  ].join("\n");
  const servicesLayer = buildServicesLayer(
    activeServices ?? [],
    ownerI18n.serviceCurrency,
    ownerI18n.chatLocale,
    { categories: serviceCategories, conversationText },
  );
  const photoEligible = (activeServices ?? []).filter((s: any) => isCatalogPhotoEligible(s.kind));
  const servicePhotosLayer = buildServicePhotosLayer(photoEligible);
  const anyPhotoPolicyActive = photoEligible.some((s: any) => {
    const effective = (s.photo_send_policy as PhotoSendPolicy | null) ?? "never";
    return effective !== "never" && Array.isArray(s.photos) && s.photos.length > 0;
  });

  // Sempre validar timezone — se inválido, força Brasília (nunca cai no fuso do servidor).
  const rawTz =
    (profile.ai_timezone as string | null) ||
    (profile.business_timezone as string | null) ||
    "America/Sao_Paulo";
  let tz = "America/Sao_Paulo";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: rawTz });
    tz = rawTz;
  } catch {
    console.log("[ai hours] timezone inválido, usando America/Sao_Paulo", { rawTz });
  }
  const aiHours = profile.ai_working_hours as WorkingHours | null;
  const bizHours = profile.business_hours as WorkingHours | null;
  // "Horário de Funcionamento" (tela Negócio) é informativo — já é citado
  // pra IA em buildProfessionalsLayer. Só "Horário de Atendimento da IA"
  // (tela IA) decide quando ela responde de verdade. Se a tela IA nunca foi
  // configurada, caímos pro horário do negócio (compat com workspaces
  // antigos que só preencheram a tela Negócio e nunca tocaram na tela IA).
  const aiHoursConfigured =
    !!aiHours && typeof aiHours === "object" && Object.keys(aiHours).length > 0;
  const bizHoursConfigured =
    !!bizHours && typeof bizHours === "object" && Object.keys(bizHours).length > 0;
  const gatingSource = aiHoursConfigured
    ? "ai_working_hours"
    : bizHoursConfigured
      ? "business_hours"
      : "none";
  const gatingHours = aiHoursConfigured ? aiHours : bizHoursConfigured ? bizHours : null;
  console.log("[ai hours] check", { tz, gatingSource, proactive: !!data.proactive });
  // Follow-up proativo não passa pela trava de horário: o agendador já empurrou
  // o envio para dentro da janela de atendimento.
  const withinAny = data.proactive ? true : isWithinHours(gatingHours, tz);
  if (!withinAny) {
    // SEGURANCA: a mensagem fora do horario so e enviada quando o usuario
    // optou EXPLICITAMENTE por ativar. Se nao houver coluna nem marcador
    // no JSON, assumimos FALSE para evitar spam quando o workspace nao
    // configurou nada (caso comum em ambientes antigos).
    const columnValue =
      typeof profile.ai_out_of_hours_enabled === "boolean" ? profile.ai_out_of_hours_enabled : null;
    const jsonFallback =
      typeof aiHours?.__out_of_hours?.enabled === "boolean" ? aiHours.__out_of_hours.enabled : null;
    const outEnabled = columnValue ?? jsonFallback ?? false;
    console.log("[ai hours] decision", {
      tz,
      gatingSource,
      column_value: columnValue,
      json_fallback: jsonFallback,
      ai_out_of_hours_enabled: outEnabled,
      action: outEnabled ? "send_out_of_hours" : "skip_out_of_hours_disabled",
    });
    if (!outEnabled) {
      if (!data.preview) {
        await supabaseAdmin.from("ai_usage_logs").insert({
          workspace_owner_id: data.workspace_owner_id,
          segment_id: segment?.id ?? null,
          contact_id: data.contact_id ?? null,
          action: "skip_out_of_hours_disabled",
          dedup_key: dedupKey,
        });
      }
      return { action: "skip", reason: "out_of_hours_disabled" };
    }
    const rawOut =
      typeof profile.ai_out_of_hours_message === "string" && profile.ai_out_of_hours_message.trim()
        ? profile.ai_out_of_hours_message
        : defaultMessageText("out_of_hours", ownerI18n.chatLocale);
    const out = renderTemplate(rawOut, {
      negocio: (profile as any).business_name ?? "nosso estabelecimento",
    });
    if (!data.preview) {
      await supabaseAdmin.from("ai_usage_logs").insert({
        workspace_owner_id: data.workspace_owner_id,
        segment_id: segment?.id ?? null,
        contact_id: data.contact_id ?? null,
        action: "send_out_of_hours",
        dedup_key: dedupKey,
      });
    }
    return { action: "send_out_of_hours", response: out };
  }

  const allKws = [
    ...(segment?.default_transfer_keywords ?? []),
    ...((profile.ai_transfer_keywords as string[] | null) ?? []),
  ].map((s) => s.toLowerCase());
  const lower = data.message.toLowerCase();
  if (!data.proactive && allKws.some((kw) => kw && lower.includes(kw))) {
    const transferEnabled =
      typeof (profile as any).msg_transfer_enabled === "boolean"
        ? (profile as any).msg_transfer_enabled
        : true;
    if (!transferEnabled) {
      // Sem texto ao cliente, mas o card ainda vai para Aguardando humano.
      if (!data.preview) {
        await supabaseAdmin.from("ai_usage_logs").insert({
          workspace_owner_id: data.workspace_owner_id,
          segment_id: segment?.id ?? null,
          contact_id: data.contact_id ?? null,
          action: "transfer_to_human",
          dedup_key: dedupKey,
        });
      }
      return { action: "transfer_to_human", response: "" };
    }
    if (!data.preview) {
      await supabaseAdmin.from("ai_usage_logs").insert({
        workspace_owner_id: data.workspace_owner_id,
        segment_id: segment?.id ?? null,
        contact_id: data.contact_id ?? null,
        action: "transfer_to_human",
        dedup_key: dedupKey,
      });
    }
    const rawTransfer =
      typeof (profile as any).msg_transfer_text === "string" &&
      (profile as any).msg_transfer_text.trim()
        ? (profile as any).msg_transfer_text
        : defaultMessageText("transfer", ownerI18n.chatLocale);
    const transferMsg = renderTemplate(rawTransfer, {
      cliente: (data as any).contact_name ?? "",
    });
    return {
      action: "transfer_to_human",
      response: transferMsg,
    };
  }

  const isFirstMessage = (data.conversation_history ?? []).length === 0;

  // ===== AGENDAMENTOS DO PRÓPRIO CONTATO (para reagendar/cancelar/consultar) =====
  let contactAppts: ContactApptRow[] = [];
  if (fixture) {
    contactAppts = fixture.contactAppointments ?? [];
  } else if (data.contact_id) {
    const lowerWindow = new Date(Date.now() - 24 * 3600_000).toISOString();
    const upperWindow = new Date(Date.now() + 60 * 24 * 3600_000).toISOString();
    const { data: rows } = await supabaseAdmin
      .from("appointments")
      .select("id,starts_at,ends_at,status,client_name,services(name),professionals(name)")
      .eq("owner_user_id", data.workspace_owner_id)
      .eq("contact_id", data.contact_id)
      .gte("starts_at", lowerWindow)
      .lte("starts_at", upperWindow)
      .order("starts_at", { ascending: true })
      .limit(20);
    contactAppts = ((rows ?? []) as any[]).map((r) => ({
      id: r.id,
      starts_at: r.starts_at,
      ends_at: r.ends_at,
      status: r.status,
      service_name: r.services?.name ?? null,
      professional_name: r.professionals?.name ?? null,
      client_name: r.client_name ?? null,
    }));
  }
  // ===== QUALIFICAÇÃO DO LEAD: a IA só SUGERE (o vendedor decide) =====
  // Só enquanto ninguém decidiu (status "new"). Sem coluna (migration
  // pendente) ou em preview/fixture: camada desligada.
  let leadStatusNow: string | null = null;
  if (!fixture && !data.preview && data.contact_id) {
    const { data: leadRow, error: leadErr } = await supabaseAdmin
      .from("contacts")
      .select("lead_status")
      .eq("id", data.contact_id)
      .eq("owner_user_id", data.workspace_owner_id)
      .maybeSingle();
    if (!leadErr) leadStatusNow = (leadRow as { lead_status?: string } | null)?.lead_status ?? null;
  }
  const leadLayer =
    leadStatusNow === "new" && !data.proactive
      ? buildLeadSuggestionLayer(
          String((profile as Record<string, unknown>).followup_qualified_criteria ?? ""),
          String((profile as Record<string, unknown>).followup_disqualified_criteria ?? ""),
        )
      : null;

  const contactApptsLayer =
    fixture || data.contact_id
      ? buildContactAppointmentsLayer(contactAppts, tz, ownerI18n.chatLocale)
      : null;

  // Dados já conhecidos do cliente (vindos do WhatsApp). A IA NUNCA deve
  // pedir telefone — o número da conversa JÁ é o WhatsApp dele.
  const knownName = (data.contact_name ?? "").trim();
  const knownPhone = (data.contact_phone ?? "").trim();
  const knownClientLayer =
    knownName || knownPhone
      ? [
          "=== DADOS JÁ CONHECIDOS DESTE CLIENTE (FONTE ÚNICA DE VERDADE) ===",
          knownName ? `Nome no WhatsApp: ${knownName}` : null,
          knownPhone ? `Telefone (WhatsApp): ${knownPhone}` : null,
          "",
          "REGRAS ABSOLUTAS:",
          "1. NUNCA peça o número de telefone — você JÁ tem (é o WhatsApp acima). Use esse telefone em qualquer agendamento.",
          "2. NUNCA peça 'um número de contato', 'telefone para finalizar', 'número para confirmação' nem nada parecido. O cliente vai estranhar.",
          "3. Use o Nome do WhatsApp como nome do cliente, a menos que ele já tenha dado um nome diferente nesta conversa ou em mensagens anteriores. Só pergunte o nome completo se o Nome do WhatsApp for claramente vazio, um apelido genérico ('Cliente', 'Z', 'A'), ou só um primeiro nome curto e você precisar do sobrenome para o registro.",
        ]
          .filter(Boolean)
          .join("\n")
      : null;

  // Agendamento: o protocolo JSON só entra no prompt (e só é executado)
  // quando o tenant ligou o toggle correspondente na tela IA.
  const afterPayment =
    (profile as any).sales_enabled === true &&
    (profile as any).sales_schedule_mode === "after_payment";
  const scheduleEnabled = Boolean(profile.ai_schedule_enabled) && !afterPayment;
  const canReschedule = Boolean(profile.ai_can_reschedule);
  const canCancel = Boolean(profile.ai_can_cancel);
  const tzOffset = formatGmtOffset(tz);
  const bookingLayer = buildBookingLayer({
    canCreate: scheduleEnabled,
    canReschedule: scheduleEnabled && canReschedule,
    canCancel: scheduleEnabled && canCancel,
    tzOffset,
  });

  const durations = (activeServices ?? [])
    .map((s: { duration_minutes?: number }) => s.duration_minutes)
    .filter((n: unknown): n is number => typeof n === "number" && n > 0);
  const suggestionBlockMin = durations.length > 0 ? Math.min(...durations) : 30;

  const professionalsLayer = buildProfessionalsLayer(pros, upcoming, bizHours, tz, {
    blockMin: suggestionBlockMin,
    bufferMin: 0,
    locale: ownerI18n.chatLocale,
  });

  // Modo coleta: a IA anota o pedido e passa para a equipe (ver ai-handoff.ts).
  const handoffMode = parseHandoffMode((profile as any).ai_handoff_mode);
  const handoffMax = handoffMaxMessages((profile as any).ai_transfer_after_messages);
  let aiStreak = 0;
  if (handoffMode === "collect" && !fixture && data.contact_id && !data.proactive) {
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const { data: outRows } = await supabaseAdmin
      .from("messages")
      .select("is_ai")
      .eq("owner_user_id", data.workspace_owner_id)
      .eq("contact_id", data.contact_id)
      .eq("direction", "outbound")
      .eq("is_internal", false)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(30);
    aiStreak = countAiStreak((outRows ?? []) as { is_ai: boolean | null }[]);
  }
  const handoffLayer =
    handoffMode === "collect" && !data.proactive
      ? buildHandoffLayer({ maxMessages: handoffMax, aiStreak })
      : null;

  const summarySection =
    data.ai_summary && data.ai_summary.trim()
      ? `=== HISTÓRICO ANTERIOR DO CLIENTE (resumo automático) ===\n${data.ai_summary.trim()}\n=== FIM DO HISTÓRICO ANTERIOR ===`
      : "";

  const finalPrompt = [
    langInstr,
    summarySection,
    buildNowLayer(tz, ownerI18n.chatLocale),
    g.ai_base_prompt,
    segment?.segment_prompt ?? "",
    buildWorkspaceLayer({
      ...profile,
      segment_default_required_fields: segment?.default_required_fields ?? [],
      __is_first_message: isFirstMessage,
      __professionals_count: pros.length,
      __chat_locale: ownerI18n.chatLocale,
      __after_payment: afterPayment,
    }),
    handoffLayer,
    professionalsLayer,
    knownClientLayer,
    contactApptsLayer,
    servicesLayer,
    servicePhotosLayer,
    bookingLayer,
    leadLayer,
  ]
    .filter(Boolean)
    .join("\n\n---\n\n");

  const model = g.gemini_model || "gemini-3.1-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${g.gemini_api_key}`;
  const lastUserParts: Array<Record<string, unknown>> = [];
  if (data.audio?.data && data.audio?.mimeType) {
    lastUserParts.push({
      inlineData: { mimeType: data.audio.mimeType, data: data.audio.data },
    });
    lastUserParts.push({
      text: data.message?.trim() || `Ouça o áudio do cliente acima e ${langInstr}`,
    });
  } else if (data.image?.data && data.image?.mimeType) {
    lastUserParts.push({
      inlineData: { mimeType: data.image.mimeType, data: data.image.data },
    });
    lastUserParts.push({
      text: `O cliente enviou esta imagem${data.message?.trim() ? ` com a mensagem: "${data.message.trim()}"` : ""}. Olhe a imagem e ${langInstr} dentro do seu papel de atendente: comente de forma útil o que você vê e responda o que o cliente perguntou. NÃO envie uma foto de volta (o cliente mandar uma imagem não é um pedido para ver fotos) e não invente serviços fora do catálogo.`,
    });
  } else {
    lastUserParts.push({ text: data.message });
  }
  const contents = [
    ...(data.conversation_history ?? []).map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: lastUserParts },
  ];
  try {
    const { res, json } = await withGeminiSlot(async () => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents,
          systemInstruction: { parts: [{ text: finalPrompt }] },
          generationConfig: {
            temperature: parseFloat(g.gemini_temperature || "0.7"),
            maxOutputTokens: parseInt(g.gemini_max_tokens || "1000", 10),
            topP: 0.95,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      return { res, json };
    });
    if (!res.ok) {
      if (!data.preview) {
        await supabaseAdmin.from("ai_usage_logs").insert({
          workspace_owner_id: data.workspace_owner_id,
          segment_id: segment?.id ?? null,
          contact_id: data.contact_id ?? null,
          action: "error",
          error_message: JSON.stringify(json).slice(0, 500),
          dedup_key: dedupKey,
        });
      }
      const retryable = retryableErrorFromHttp(res.status, res.headers.get("retry-after"));
      if (retryable && !data.preview) throw retryable;
      return { action: "error", error: `HTTP ${res.status}` };
    }
    let text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    // HANDOFF_JSON sai do texto antes de tudo. Vem do modo coleta ou do
    // catálogo (categoria sob medida / serviço a verificar), em qualquer modo.
    let handoff: HandoffParse | null = null;
    if (!data.proactive) {
      handoff = parseHandoff(text);
      if (handoff.found) text = handoff.cleanedText;
    }

    // LEAD_JSON (sugestão de qualificação) sai do texto em qualquer posição,
    // sem levar junto os outros marcadores. Só vira sugestão — nunca status.
    {
      const lead = extractLeadSuggestion(text);
      if (lead.found) {
        text = lead.cleanedText;
        if (lead.suggestion && leadLayer && data.contact_id && !data.preview) {
          const { recordLeadSuggestionFromChat } = await import("@/lib/lead-followup.server");
          await recordLeadSuggestionFromChat({
            ownerId: data.workspace_owner_id,
            contactId: data.contact_id,
            suggestion: lead.suggestion,
            reason: lead.reason,
          });
        }
      }
    }

    // Trava anti-prematuro: se a IA ainda está pedindo confirmação NO MESMO
    // texto onde emitiu o JSON, descarta a execução (viola o protocolo de 2 etapas).
    const textWithoutJson = text
      .replace(/APPOINTMENT_JSON:\{[\s\S]*?\}\s*$/, "")
      .replace(/RESCHEDULE_JSON:\{[\s\S]*?\}\s*$/, "")
      .replace(/CANCEL_JSON:\{[\s\S]*?\}\s*$/, "")
      .trim();
    const asksForConfirmation =
      /(posso\s+confirmar|confirma\s*\?|posso\s+marcar\??|posso\s+agendar\??|posso\s+cancelar\??|posso\s+remarcar\??|tudo\s+certo\??|fica\s+bom\??|fechado\??)/i.test(
        textWithoutJson,
      );

    // Intenção do cliente nesta mensagem: bloqueia APPOINTMENT_JSON se ele
    // acabou de pedir cancelamento/remarcação.
    const userMsgLower = (data.message ?? "").toLowerCase();
    const userWantsCancel =
      /\b(desmarc|cancel|n[aã]o\s+(vou|posso)\s+mais|n[aã]o\s+poderei|n[aã]o\s+vai\s+dar)/i.test(
        userMsgLower,
      );
    const userWantsReschedule =
      /\b(remarc|mudar\s+(o\s+)?hor[aá]rio|trocar\s+(o\s+)?hor[aá]rio|adiantar|adiar|passar\s+para|outro\s+dia|outro\s+hor[aá]rio)/i.test(
        userMsgLower,
      );

    // Helper: traduz reason de falha em mensagem honesta pro cliente.
    const friendlyReason = (
      action: "create" | "reschedule" | "cancel",
      reason?: string,
      ctx?: {
        professional_name?: string | null;
        working_hours_hint?: string;
        service_candidates?: string[];
      },
    ): string => {
      // Aceita reasons prefixadas pelo reschedule (ex.: "create:slot_taken", "cancel:appointment_not_found").
      const bare = reason?.includes(":") ? reason.split(":").slice(1).join(":") : reason;
      switch (bare) {
        case "outside_working_hours": {
          const quem = ctx?.professional_name
            ? `${ctx.professional_name} não atende`
            : "Não atendemos";
          const quando = ctx?.working_hours_hint
            ? ` Os horários são: ${ctx.working_hours_hint}.`
            : "";
          return `${quem} nesse horário.${quando} Qual outro horário fica bom pra você?`;
        }
        case "slot_taken":
          return "Esse horário acabou de ser ocupado. Pode me dizer outro horário?";
        case "past_date":
          return "Esse horário já passou. Qual outro fica bom pra você?";
        case "bad_date":
          return "Tive um problema técnico aqui — pode repetir a data e a hora desejadas?";
        case "ambiguous_appointment":
          return "Você tem mais de um agendamento ativo. Me diga o dia e a hora do que você quer mudar.";
        case "no_active_appointment":
          return "Não encontrei nenhum agendamento ativo seu. Quer marcar um novo?";
        case "appointment_not_found":
        case "already_cancelled":
          return "Esse agendamento não está mais ativo no sistema. Quer marcar um novo?";
        case "service_ambiguous": {
          const opts = ctx?.service_candidates ?? [];
          if (opts.length >= 2) {
            const lista = `${opts.slice(0, -1).join(", ")} ou ${opts[opts.length - 1]}`;
            return `Só pra eu registrar certinho: é ${lista}?`;
          }
          return "Só pra eu registrar certinho: qual serviço exatamente você quer agendar?";
        }
        case "service_not_found":
        case "service_missing":
          return "Só pra eu registrar certinho: qual serviço exatamente você quer agendar?";
        case "missing_phone":
        case "contact_create_failed":
          return "Tive um problema ao registrar seus dados. Pode me confirmar seu nome, por favor?";
        case "professional_required":
          return "Preciso saber com qual profissional você quer marcar — pode me confirmar o nome?";
        case "client_name_required":
          return "Para registrar o agendamento eu preciso do nome da pessoa que vai ser atendida. Como ela se chama?";
        case "malformed_batch":
          return "Tive um problema técnico ao processar os agendamentos — pode repetir os horários desejados, um de cada vez?";
        default:
          return action === "reschedule"
            ? "Não consegui concluir o reagendamento aqui. Pode tentar de novo me dizendo o novo horário?"
            : action === "cancel"
              ? "Não consegui concluir o cancelamento aqui. Pode confirmar qual agendamento você quer cancelar?"
              : "Não consegui concluir o agendamento aqui. Pode repetir o horário desejado?";
      }
    };

    // Detecta bloco APPOINTMENT_JSON emitido pela IA (objeto único ou lote em array)
    {
      const extraction = extractAppointmentPayloads(text);
      if (extraction) {
        const skip =
          !scheduleEnabled || asksForConfirmation || userWantsCancel || userWantsReschedule;
        text = extraction.cleanedText;
        if (skip) {
          console.warn("[ai booking] APPOINTMENT_JSON ignorado (protocolo/intenção/toggle)", {
            scheduleEnabled,
            asksForConfirmation,
            userWantsCancel,
            userWantsReschedule,
          });
        } else if (extraction.payloads.length === 0) {
          // Marcador presente mas nada parseável (JSON quebrado/blob inválido).
          if (extraction.malformedCount > 0) text = friendlyReason("create", "malformed_batch");
        } else {
          const enriched = extraction.payloads.map((p) => ({
            ...p,
            contact_id: data.contact_id ?? (p as any).contact_id ?? null,
            client_phone: (p as any).client_phone || knownPhone || undefined,
            client_name: (p as any).client_name || knownName || undefined,
          }));
          if (data.preview) {
            // preview: não cria de fato, só valida que chegou até aqui.
          } else if (enriched.length === 1) {
            const r = await createAppointmentFromAI(enriched[0] as any, {
              id: profile.id,
              business_timezone: profile.business_timezone ?? null,
              business_name: profile.business_name ?? null,
              business_hours: bizHours,
            });
            if (!r.ok) {
              console.warn("[ai booking] falhou:", r.reason);
              text = friendlyReason("create", r.reason, r);
            } else if (r.confirmation_sent) {
              // O template (personalizável em Configurações) já foi enviado —
              // evita duplicar com a frase solta da IA.
              text = "";
            }
          } else {
            const batch = await createAppointmentBatchFromAI(enriched as any, {
              id: profile.id,
              business_timezone: profile.business_timezone ?? null,
              business_name: profile.business_name ?? null,
              business_hours: bizHours,
            });
            if (batch.allFailed) {
              text = friendlyReason("create", batch.results[0]?.reason, batch.results[0]);
            } else if (batch.anyFailed) {
              text = batch.summaryTextForAi;
            } else if (batch.confirmationSent) {
              text = "";
            }
          }
        }
      }
    }

    // Detecta bloco RESCHEDULE_JSON. Aceita objeto único OU array — o cliente
    // pode remarcar mais de um agendamento no mesmo turno (ex.: o dele e o de
    // um familiar). O texto é limpo SEMPRE, mesmo com JSON quebrado.
    {
      const extraction = extractJsonBlocks(text, "RESCHEDULE_JSON:");
      if (extraction) {
        text = extraction.cleanedText;
        if (!scheduleEnabled || !canReschedule) {
          console.warn("[ai reschedule] ignorado: toggle desligado");
        } else if (asksForConfirmation) {
          console.warn("[ai reschedule] ignorado: ainda pedindo confirmação");
        } else if (extraction.payloads.length === 0) {
          console.warn("[ai reschedule] nenhum payload parseável");
          text = friendlyReason("reschedule", "bad_date");
        } else if (!data.preview) {
          let allOk = true;
          let allConfirmed = true;
          let firstFail: {
            reason?: string;
            professional_name?: string | null;
            working_hours_hint?: string;
          } = {};
          // Sequencial de propósito: cada remarcação libera/ocupa slot e a
          // próxima precisa enxergar o estado já persistido.
          for (const payload of extraction.payloads) {
            console.log("[ai reschedule] payload:", JSON.stringify(payload));
            const r = await rescheduleAppointmentFromAI(
              { ...(payload as any), contact_id: data.contact_id ?? null },
              {
                id: profile.id,
                business_hours: bizHours,
                business_timezone: profile.business_timezone ?? null,
                business_name: profile.business_name ?? null,
              },
            );
            if (!r.ok) {
              allOk = false;
              if (!firstFail.reason) firstFail = r;
              console.warn("[ai reschedule] falhou:", r.reason);
            }
            if (!r.confirmation_sent) allConfirmed = false;
          }
          if (!allOk) text = friendlyReason("reschedule", firstFail.reason, firstFail);
          else if (allConfirmed) text = "";
        }
      }
    }

    // Detecta bloco CANCEL_JSON
    {
      const extraction = extractJsonBlocks(text, "CANCEL_JSON:");
      if (extraction) {
        text = extraction.cleanedText;
        if (!scheduleEnabled || !canCancel) {
          console.warn("[ai cancel] ignorado: toggle desligado");
        } else if (asksForConfirmation) {
          console.warn("[ai cancel] ignorado: ainda pedindo confirmação");
        } else if (extraction.payloads.length === 0) {
          console.warn("[ai cancel] nenhum payload parseável");
          text = friendlyReason("cancel", "bad_date");
        } else if (!data.preview) {
          let allOk = true;
          let allConfirmed = true;
          let firstReason: string | undefined;
          for (const payload of extraction.payloads) {
            console.log("[ai cancel] payload:", JSON.stringify(payload));
            const r = await cancelAppointmentFromAI(
              { ...(payload as any), contact_id: data.contact_id ?? null },
              {
                id: profile.id,
                business_timezone: profile.business_timezone ?? null,
                business_name: profile.business_name ?? null,
              },
            );
            if (!r.ok) {
              allOk = false;
              if (!firstReason) firstReason = r.reason;
              console.warn("[ai cancel] falhou:", r.reason);
            }
            if (!r.confirmation_sent) allConfirmed = false;
          }
          if (!allOk) text = friendlyReason("cancel", firstReason);
          else if (allConfirmed) text = "";
        }
      }
    }

    // Detecta bloco PHOTO_JSON (envio de foto de serviço). Guarda de
    // segurança extra em relação aos outros marcadores: sendServicePhotoFromAI
    // recheca no servidor a política do serviço, o escopo do tenant e o
    // anti-spam — nunca confia só no marcador da IA.
    if (anyPhotoPolicyActive) {
      const extraction = extractJsonBlocks(text, "PHOTO_JSON:");
      if (extraction) {
        text = extraction.cleanedText;
        if (extraction.payloads.length > 0 && !data.preview) {
          const payload = extraction.payloads[0] as { service_id?: string; photo_id?: string };
          const r = await sendServicePhotoFromAI(payload, profile.id, data.contact_id);
          if (!r.ok) {
            console.warn("[ai photo] falhou:", r.reason);
            // Falhas silenciosas (feature desligada, anti-spam) só removem o
            // marcador, sem gerar texto extra — não é algo que o cliente
            // precise saber. As "reais" ganham uma resposta honesta, porque
            // aqui a IA já prometeu a foto no texto: deixar passar calado faz
            // ela mentir ("segue a foto" sem foto nenhuma).
            if (
              r.reason === "service_not_found" ||
              r.reason === "photo_not_found" ||
              r.reason === "unsupported_format"
            ) {
              text =
                "No momento não tenho uma foto desse serviço aqui, mas posso te explicar melhor!";
            } else if (r.reason === "send_failed") {
              text =
                "Tive um problema técnico ao enviar a foto agora. Posso te explicar em texto, ou prefere falar com um atendente?";
            }
          }
        }
      }
    }
    const usage = json.usageMetadata ?? {};
    const tokensIn = usage.promptTokenCount ?? 0;
    const tokensOut = usage.candidatesTokenCount ?? 0;
    const tokensTotal = usage.totalTokenCount ?? tokensIn + tokensOut;
    const costCents = estimateCostCents(tokensIn, tokensOut);
    if (!data.preview) {
      await supabaseAdmin.from("ai_usage_logs").insert({
        workspace_owner_id: data.workspace_owner_id,
        segment_id: segment?.id ?? null,
        contact_id: data.contact_id ?? null,
        action: "send_message",
        tokens_input: tokensIn,
        tokens_output: tokensOut,
        tokens_total: tokensTotal,
        cost_estimate_cents: costCents,
        dedup_key: dedupKey,
      });
    }
    // Rede de segurança: nenhum bloco de protocolo pode sair daqui pro cliente,
    // mesmo que um parser acima não tenha casado (foi assim que um
    // RESCHEDULE_JSON em array vazou cru, com uuids, no WhatsApp do cliente).
    const safeText = stripProtocolBlocks(text);
    if (safeText !== text) {
      console.error("[ai] bloco de protocolo escapou dos parsers — texto sanitizado", {
        original: text.slice(0, 300),
      });
    }
    // Modo coleta: passou o resumo, ou atingiu o teto de mensagens → equipe.
    if (handoff?.found || (handoffLayer && isLastAiTurn(aiStreak, handoffMax))) {
      return {
        action: "transfer_to_human",
        response: safeText,
        handoff_note: handoffNoteText(handoff?.summary ?? "", !handoff?.found),
      };
    }
    return { action: "send_message", response: safeText, tokens_total: tokensTotal };
  } catch (e) {
    if (e instanceof RetryableJobError) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    if (!data.preview) {
      await supabaseAdmin.from("ai_usage_logs").insert({
        workspace_owner_id: data.workspace_owner_id,
        segment_id: segment?.id ?? null,
        contact_id: data.contact_id ?? null,
        action: "error",
        error_message: msg.slice(0, 500),
        dedup_key: dedupKey,
      });
    }
    return { action: "error", error: msg };
  }
}
