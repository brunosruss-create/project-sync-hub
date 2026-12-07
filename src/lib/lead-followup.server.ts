// Follow-up / resgate de leads com IA.
//
// A IA persegue de forma cirúrgica só leads com interesse real que sumiram
// (ghosted) ou não compareceram (no_show), com número de tentativas e cadência
// configuráveis por workspace. Reaproveita a fila message_jobs (job_type
// 'lead_followup') e o envio por canal de deliverCustomerMessage (QR / WhatsApp
// Oficial / Instagram / Facebook).
//
// Dois tipos de job:
//   - mode:'probe'   → sonda de silêncio. Enfileirada quando a IA responde e
//                      passa a esperar o cliente. Reprogramada a cada resposta
//                      de saída. Quando dispara, se o lead continua frio e é
//                      qualificado, cria a sequência e manda a 1ª tentativa.
//   - mode:'attempt' → uma tentativa da sequência. Ao terminar, agenda a
//                      próxima ou encerra (exhausted).
//
// Escrita 100% no servidor (worker/service role). Nunca importar no cliente.

import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runAiResponse } from "@/lib/ai-respond.server";
import { buildConversationContext } from "@/lib/message-processing.server";
import { deliverCustomerMessage } from "@/lib/booking-confirmation.server";
import { sendZernioToContact } from "@/lib/zernio.server";
import { loadGeminiCredentials } from "@/lib/ai-credentials.server";
import { withGeminiSlot } from "@/lib/gemini-slot";
import { shouldRunAi } from "@/lib/workspace-capabilities.server";
import { isWithinCustomerCareWindow } from "@/lib/meta-automation-template";
import { parseContactChannel } from "@/lib/contact-channel";
import { type RawHours } from "@/lib/working-hours";
import {
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_GHOST_HOURS,
  DEFAULT_NO_SHOW_HOURS,
  DISABLED_CONFIG,
  clampInt,
  toHoursArray,
  isOptOut,
  delayHoursForAttempt,
  toneLine,
  nextAllowedSendTime,
  followupDecision,
  maxAttemptsForLead,
  parseLeadStatus,
  shouldSkipLightAttempt,
  type LeadStatus,
  followupSendHours,
  ACTIVE_APPOINTMENT_STATUSES,
  type ContactAppointment,
  type ContactFollowupState,
  type FollowupDecision,
  type FollowupConfig,
  type FollowupTrigger,
} from "@/lib/lead-followup-policy";

export { isOptOut, nextAllowedSendTime } from "@/lib/lead-followup-policy";
export type { FollowupConfig, FollowupTrigger } from "@/lib/lead-followup-policy";

const DEFAULT_OPTOUT = DISABLED_CONFIG.optoutKeywords;

type FollowupContext = {
  config: FollowupConfig;
  aiEnabled: boolean;
  tz: string;
  /** Janela de envio: horário do negócio (ou o da IA, se o negócio não tiver). */
  aiHours: RawHours;
  businessName: string;
};

const DISABLED: FollowupConfig = DISABLED_CONFIG;

/**
 * Carrega config + contexto do workspace. Falha FECHADA: qualquer erro (ex.:
 * migration ainda não aplicada, coluna ausente) devolve `enabled: false`, então
 * o follow-up nunca dispara sem estar configurado de verdade.
 */
export async function loadFollowupContext(ownerId: string): Promise<FollowupContext> {
  try {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select(
        "ai_enabled,ai_working_hours,business_hours,ai_timezone,business_timezone,business_name," +
          "followup_enabled,followup_max_attempts,followup_ghost_hours,followup_no_show_hours," +
          "followup_on_ghost,followup_on_no_show,followup_respect_ai_hours," +
          "followup_intervals_hours,followup_optout_keywords",
      )
      .eq("id", ownerId)
      .maybeSingle();
    if (error || !data) return { ...emptyCtx() };
    const row = data as unknown as Record<string, unknown>;
    const config: FollowupConfig = {
      enabled: row.followup_enabled === true,
      maxAttempts: clampInt(row.followup_max_attempts, 1, 5, DEFAULT_MAX_ATTEMPTS),
      ghostHours: clampInt(row.followup_ghost_hours, 1, 336, DEFAULT_GHOST_HOURS),
      noShowHours: clampInt(row.followup_no_show_hours, 1, 336, DEFAULT_NO_SHOW_HOURS),
      onGhost: row.followup_on_ghost !== false,
      onNoShow: row.followup_on_no_show !== false,
      respectAiHours: row.followup_respect_ai_hours !== false,
      intervalsHours: toHoursArray(row.followup_intervals_hours),
      optoutKeywords: Array.isArray(row.followup_optout_keywords)
        ? (row.followup_optout_keywords as string[])
        : DEFAULT_OPTOUT,
    };
    // A janela é o horário do negócio, então o fuso também é o do negócio.
    const rawTz =
      (row.business_timezone as string | null) ||
      (row.ai_timezone as string | null) ||
      "America/Sao_Paulo";
    let tz = "America/Sao_Paulo";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: rawTz });
      tz = rawTz;
    } catch {
      /* fuso inválido → Brasília */
    }
    const aiHoursRaw = (row.ai_working_hours as RawHours) ?? null;
    const bizHoursRaw = (row.business_hours as RawHours) ?? null;
    return {
      config,
      aiEnabled: row.ai_enabled === true,
      tz,
      aiHours: followupSendHours(bizHoursRaw, aiHoursRaw),
      businessName: (row.business_name as string | null) ?? "nosso estabelecimento",
    };
  } catch (e) {
    console.warn("[lead-followup] loadFollowupContext falhou:", (e as Error)?.message ?? e);
    return { ...emptyCtx() };
  }
}

function emptyCtx(): FollowupContext {
  return {
    config: { ...DISABLED },
    aiEnabled: false,
    tz: "America/Sao_Paulo",
    aiHours: null,
    businessName: "nosso estabelecimento",
  };
}

function instanceHint(ownerId: string, channel: string | null | undefined): string {
  const ch = parseContactChannel(channel);
  if (ch === "whatsapp_cloud" || ch === "instagram" || ch === "facebook") return `zernio:${ch}`;
  return `zf_${ownerId.replace(/-/g, "").slice(0, 24)}`;
}

// ── Sequência: consultas de estado ──────────────────────────

type ActiveSequence = {
  id: string;
  owner_user_id: string;
  trigger: FollowupTrigger;
  attempts_made: number;
  max_attempts: number;
  angle: string | null;
};

async function findActiveSequence(contactId: string): Promise<ActiveSequence | null> {
  const { data } = await supabaseAdmin
    .from("lead_followup_sequences")
    .select("id,owner_user_id,trigger,attempts_made,max_attempts,angle")
    .eq("contact_id", contactId)
    .eq("status", "active")
    .maybeSingle();
  return (data as unknown as ActiveSequence | null) ?? null;
}

async function cancelPendingFollowupJobs(contactId: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({ status: "done", last_error: "followup_cancelled" })
    .eq("job_type", "lead_followup")
    .eq("status", "pending")
    .eq("contact_id", contactId);
  if (error) console.warn("[lead-followup] cancel jobs falhou:", error.message);
}

/** Tira o contato da coluna Follow-up (urgent) de volta para Em Atendimento. */
async function moveOutOfFollowupColumn(ownerId: string, contactId: string): Promise<void> {
  await supabaseAdmin
    .from("contacts")
    .update({ kanban_column: "in_progress" })
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .eq("kanban_column", "urgent");
}

async function setSequenceStatus(
  sequenceId: string,
  status: "won" | "stopped" | "exhausted",
): Promise<void> {
  await supabaseAdmin
    .from("lead_followup_sequences")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", sequenceId);
}

// ── Estado do contato (agenda + humano) ─────────────────────

/**
 * Agendamentos ativos e dono da conversa. Falha FECHADA: se a consulta der
 * erro, devolve um estado que bloqueia (melhor não mandar do que mandar
 * "quer agendar?" para quem já está agendado).
 */
async function loadContactFollowupState(
  ownerId: string,
  contactId: string,
): Promise<ContactFollowupState> {
  const blocked: ContactFollowupState = {
    assignedAgentId: null,
    kanbanColumn: "waiting_human", // → followupDecision = blocked
    appointments: [],
  };
  try {
    const { data: contact, error: cErr } = await supabaseAdmin
      .from("contacts")
      .select("assigned_agent_id,kanban_column,lead_status,followup_opted_out_at")
      .eq("id", contactId)
      .eq("owner_user_id", ownerId)
      .maybeSingle();
    if (cErr || !contact) return blocked;
    // Folga de 12h para trás: pega o que está acontecendo agora (ends_at no futuro).
    const since = new Date(Date.now() - 12 * 3600_000).toISOString();
    const { data: appts, error: aErr } = await supabaseAdmin
      .from("appointments")
      .select("starts_at,ends_at,status")
      .eq("owner_user_id", ownerId)
      .eq("contact_id", contactId)
      .in("status", [...ACTIVE_APPOINTMENT_STATUSES])
      .gte("starts_at", since)
      .limit(20);
    if (aErr) return blocked;
    const c = contact as Record<string, unknown>;
    return {
      assignedAgentId: (c.assigned_agent_id as string | null) ?? null,
      kanbanColumn: (c.kanban_column as string | null) ?? null,
      appointments: (appts ?? []) as unknown as ContactAppointment[],
      leadStatus: parseLeadStatus(c.lead_status),
      optedOut: !!c.followup_opted_out_at,
    };
  } catch (e) {
    console.warn("[lead-followup] loadContactFollowupState falhou:", (e as Error)?.message ?? e);
    return blocked;
  }
}

async function contactDecision(
  ownerId: string,
  contactId: string,
  trigger: FollowupTrigger = "ghosted",
): Promise<FollowupDecision> {
  const state = await loadContactFollowupState(ownerId, contactId);
  const decision = followupDecision(state, new Date(), trigger);
  if (decision.kind === "blocked") {
    console.log("[lead-followup] bloqueado", { contactId, reason: decision.reason });
  }
  return decision;
}

// ── Agendamento de tentativas ───────────────────────────────

async function scheduleAttempt(args: {
  ctx: FollowupContext;
  sequenceId: string;
  ownerId: string;
  contactId: string;
  channel: string | null;
  attemptsMade: number;
  firstDelayHours: number;
}): Promise<void> {
  const { ctx, sequenceId, ownerId, contactId, channel, attemptsMade, firstDelayHours } = args;
  const delayH = delayHoursForAttempt(ctx.config, attemptsMade, firstDelayHours);
  let when = new Date(Date.now() + delayH * 3600_000);
  when = nextAllowedSendTime(ctx.aiHours, ctx.tz, when, ctx.config.respectAiHours);
  const { error } = await supabaseAdmin.from("message_jobs").insert({
    workspace_owner_id: ownerId,
    contact_id: contactId,
    instance_name: instanceHint(ownerId, channel),
    job_type: "lead_followup",
    scheduled_at: when.toISOString(),
    status: "pending",
    payload: { mode: "attempt", sequence_id: sequenceId, attempt: attemptsMade + 1 },
  });
  if (error) console.warn("[lead-followup] agendar tentativa falhou:", error.message);
}

async function requeueAttempt(args: {
  ownerId: string;
  contactId: string;
  channel: string | null;
  sequenceId: string;
  attempt: number;
  when: Date;
}): Promise<void> {
  const { error } = await supabaseAdmin.from("message_jobs").insert({
    workspace_owner_id: args.ownerId,
    contact_id: args.contactId,
    instance_name: instanceHint(args.ownerId, args.channel),
    job_type: "lead_followup",
    scheduled_at: args.when.toISOString(),
    status: "pending",
    payload: { mode: "attempt", sequence_id: args.sequenceId, attempt: args.attempt },
  });
  if (error) console.warn("[lead-followup] reprogramar tentativa falhou:", error.message);
}

// ── Sonda de silêncio (ghosted) ─────────────────────────────

/**
 * (Re)programa a sonda de silêncio quando a IA/humano acabou de responder e
 * agora espera o cliente. Reprograma a cada resposta (reinicia o relógio).
 * Best-effort: nunca deve derrubar o envio da mensagem que a chamou.
 */
export async function scheduleGhostProbe(args: {
  ownerId: string;
  contactId: string;
  channel?: string | null;
}): Promise<void> {
  try {
    const ctx = await loadFollowupContext(args.ownerId);
    if (!ctx.config.enabled || !ctx.config.onGhost) return;
    // Já perseguindo este contato? Não sondar em paralelo.
    if (await findActiveSequence(args.contactId)) return;

    const when = nextAllowedSendTime(
      ctx.aiHours,
      ctx.tz,
      new Date(Date.now() + ctx.config.ghostHours * 3600_000),
      ctx.config.respectAiHours,
    );

    const { data: existing } = await supabaseAdmin
      .from("message_jobs")
      .select("id")
      .eq("contact_id", args.contactId)
      .eq("job_type", "lead_followup")
      .eq("status", "pending")
      .filter("payload->>mode", "eq", "probe")
      .maybeSingle();

    if (existing?.id) {
      await supabaseAdmin
        .from("message_jobs")
        .update({ scheduled_at: when.toISOString() })
        .eq("id", (existing as { id: string }).id);
      return;
    }
    await supabaseAdmin.from("message_jobs").insert({
      workspace_owner_id: args.ownerId,
      contact_id: args.contactId,
      instance_name: instanceHint(args.ownerId, args.channel ?? null),
      job_type: "lead_followup",
      scheduled_at: when.toISOString(),
      status: "pending",
      payload: { mode: "probe" },
    });
  } catch (e) {
    console.warn("[lead-followup] scheduleGhostProbe falhou:", (e as Error)?.message ?? e);
  }
}

async function runProbe(ownerId: string, contactId: string): Promise<void> {
  const ctx = await loadFollowupContext(ownerId);
  if (!ctx.config.enabled || !ctx.config.onGhost) return;
  const { data: contact } = await supabaseAdmin
    .from("contacts")
    .select("id,last_direction,kanban_column,is_blocked,is_archived")
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .maybeSingle();
  if (!contact) return;
  const c = contact as Record<string, unknown>;
  if (c.is_blocked === true || c.is_archived === true) return;
  const col = String(c.kanban_column ?? "");
  if (col === "resolved" || col === "archived") return;
  // Cliente respondeu → não está frio.
  if (c.last_direction === "inbound") return;
  if (await findActiveSequence(contactId)) return;
  if ((await contactDecision(ownerId, contactId)).kind === "blocked") return;
  await startFollowupSequence({ ownerId, contactId, trigger: "ghosted", firstDelayHours: 0 });
}

// ── Classificador de intenção (cirúrgico) ───────────────────

// Schema com valores string literais (equivalem ao enum Type do @google/genai)
// para não precisar importar o pacote no topo — ele é carregado sob demanda em
// classifyLeadIntent (evita quebrar a resolução ESM em ambiente de teste).
const INTENT_SCHEMA = {
  type: "OBJECT",
  properties: {
    qualified: { type: "BOOLEAN" },
    intent: { type: "STRING", enum: ["high", "medium", "low", "none"] },
    reason: { type: "STRING" },
    angle: { type: "STRING" },
    junk: { type: "BOOLEAN" },
  },
  required: ["qualified", "intent", "reason", "angle", "junk"],
};

export type LeadIntent = {
  qualified: boolean;
  intent: "high" | "medium" | "low" | "none";
  reason: string;
  angle: string;
  /** Caso óbvio para NÃO mandar nem a tentativa leve (spam, número errado…). */
  junk?: boolean;
};

/** Critérios de qualificação escritos pela empresa (configurações da IA). */
async function loadLeadCriteria(
  ownerId: string,
): Promise<{ qualified: string; disqualified: string }> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("followup_qualified_criteria,followup_disqualified_criteria")
    .eq("id", ownerId)
    .maybeSingle();
  if (error || !data) return { qualified: "", disqualified: "" };
  const r = data as Record<string, unknown>;
  return {
    qualified: String(r.followup_qualified_criteria ?? "").trim(),
    disqualified: String(r.followup_disqualified_criteria ?? "").trim(),
  };
}

/**
 * Decide se vale perseguir este lead. Fecha a favor de NÃO perseguir: qualquer
 * erro ou dúvida devolve `qualified: false`. Só high/medium qualificam.
 */
export async function classifyLeadIntent(ownerId: string, contactId: string): Promise<LeadIntent> {
  try {
    const { conversation_history, aiSummary } = await buildConversationContext(ownerId, contactId);
    if (!conversation_history || conversation_history.length === 0) {
      return { qualified: false, intent: "none", reason: "sem histórico", angle: "" };
    }
    const transcript = conversation_history
      .map((m) => `${m.role === "user" ? "Cliente" : "Atendente"}: ${m.content}`)
      .join("\n");
    const criteria = await loadLeadCriteria(ownerId);
    const prompt = [
      "Você é um analista de vendas. Abaixo está a conversa entre o atendente de um negócio e um possível cliente pelo WhatsApp/Instagram/Facebook.",
      aiSummary ? `Resumo do histórico antigo: ${aiSummary}` : "",
      "",
      "Conversa:",
      transcript,
      "",
      "Decida se este é um LEAD com interesse REAL de compra/agendamento que vale a pena reengajar (ele demonstrou intenção e sumiu), ou se NÃO vale perseguir.",
      "NÃO qualifique (qualified=false) se for: alguém só tirando uma dúvida rápida sem intenção de fechar, cliente já atendido pedindo suporte, número errado, spam, curioso, ou quem pediu para não ser contatado.",
      "Qualifique (qualified=true) apenas com interesse claro (intent high ou medium): pediu preço, perguntou horário, quis agendar, demonstrou desejo do serviço.",
      criteria.qualified ? `Para ESTE negócio, lead qualificado é: ${criteria.qualified}` : "",
      criteria.disqualified
        ? `Para ESTE negócio, NÃO é lead (desqualifica): ${criteria.disqualified}`
        : "",
      "intent: high = quase fechando; medium = interesse claro mas indeciso; low = curiosidade; none = sem interesse.",
      "junk=true SOMENTE em caso óbvio de que nem uma mensagem leve de retomada faz sentido: spam, número errado, mensagem sem sentido, golpe, ou o cliente pediu para não ser contatado. Na dúvida, junk=false.",
      "reason: em uma frase curta e objetiva, o motivo da avaliação (será mostrado ao vendedor).",
      "angle: em uma frase curta, o gancho para retomar (ex.: 'interessada no clareamento, travou no preço'). Vazio se não qualificado.",
      "Responda apenas o JSON.",
    ]
      .filter(Boolean)
      .join("\n");

    const creds = await loadGeminiCredentials();
    const { GoogleGenAI } = await import("@google/genai");
    const client = new GoogleGenAI({ apiKey: creds.apiKey });
    const response = await withGeminiSlot(() =>
      client.models.generateContent({
        model: creds.model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          responseSchema: INTENT_SCHEMA as any,
          temperature: 0.2,
        },
      }),
    );
    const text = (response as { text?: string }).text;
    if (!text) return { qualified: false, intent: "none", reason: "sem resposta", angle: "" };
    const parsed = JSON.parse(text) as Partial<LeadIntent>;
    const intent =
      parsed.intent === "high" || parsed.intent === "medium" || parsed.intent === "low"
        ? parsed.intent
        : "none";
    const qualified = parsed.qualified === true && (intent === "high" || intent === "medium");
    return {
      qualified,
      intent,
      reason: String(parsed.reason ?? ""),
      angle: String(parsed.angle ?? ""),
      junk: parsed.junk === true,
    };
  } catch (e) {
    console.warn("[lead-followup] classifyLeadIntent falhou:", (e as Error)?.message ?? e);
    return { qualified: false, intent: "none", reason: "erro na classificação", angle: "" };
  }
}

// ── Início da sequência ─────────────────────────────────────

/**
 * Cria uma sequência de follow-up se o lead qualificar. Retorna se começou.
 * No-show pula a classificação (quem agenda já demonstrou interesse forte).
 */
export async function startFollowupSequence(args: {
  ownerId: string;
  contactId: string;
  trigger: FollowupTrigger;
  appointmentId?: string | null;
  firstDelayHours?: number;
  /** Vendedor mandou "enviar mesmo assim": ignora o filtro da IA. */
  force?: boolean;
}): Promise<{ started: boolean }> {
  const { ownerId, contactId, trigger, appointmentId } = args;
  const ctx = await loadFollowupContext(ownerId);
  if (!ctx.config.enabled) return { started: false };
  if (trigger === "ghosted" && !ctx.config.onGhost) return { started: false };
  if (trigger === "no_show" && !ctx.config.onNoShow) return { started: false };
  if (!ctx.aiEnabled) return { started: false };
  if (await findActiveSequence(contactId)) return { started: false };
  // Status do lead, pedido para parar, horário marcado ou fila humana.
  const state = await loadContactFollowupState(ownerId, contactId);
  const decision = followupDecision(state, new Date(), trigger);
  if (decision.kind === "blocked") {
    console.log("[lead-followup] não inicia", { contactId, reason: decision.reason });
    return { started: false };
  }
  const leadStatus = state.leadStatus ?? "new";

  let intent: LeadIntent;
  if (trigger === "no_show") {
    intent = {
      qualified: true,
      intent: "high",
      reason: "faltou ao horário agendado",
      angle: "faltou ao horário agendado e pode querer remarcar",
    };
  } else {
    // A IA avalia a conversa: vira SUGESTÃO para o vendedor (nunca muda o
    // status) e dá o gancho da mensagem. Só barra a tentativa leve de lead
    // novo em caso óbvio — e avisa (lead_suggestion_skipped).
    intent = await classifyLeadIntent(ownerId, contactId);
    const skip = !args.force && shouldSkipLightAttempt(leadStatus, intent);
    await recordLeadSuggestion(ownerId, contactId, leadStatus, intent, skip);
    if (skip) return { started: false };
  }

  const { data: created, error } = await supabaseAdmin
    .from("lead_followup_sequences")
    .insert({
      owner_user_id: ownerId,
      contact_id: contactId,
      trigger,
      status: "active",
      attempts_made: 0,
      max_attempts: maxAttemptsForLead(leadStatus, ctx.config.maxAttempts, trigger),
      intent: intent.intent,
      angle: intent.angle,
      appointment_id: appointmentId ?? null,
    })
    .select("id")
    .single();
  if (error || !created) {
    // Violação do índice único (corrida) ou coluna ausente → não começa.
    if (error && !/duplicate|unique/i.test(error.message)) {
      console.warn("[lead-followup] criar sequência falhou:", error.message);
    }
    return { started: false };
  }

  // Kanban vira Follow-up (urgent) — finalmente automático.
  await supabaseAdmin
    .from("contacts")
    .update({ kanban_column: "urgent" })
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .not("kanban_column", "in", "(resolved,archived)");

  const { data: contactCh } = await supabaseAdmin
    .from("contacts")
    .select("channel")
    .eq("id", contactId)
    .maybeSingle();
  const firstDelay =
    args.firstDelayHours ??
    (trigger === "no_show" ? ctx.config.noShowHours : ctx.config.ghostHours);
  await scheduleAttempt({
    ctx,
    sequenceId: (created as { id: string }).id,
    ownerId,
    contactId,
    channel: (contactCh as { channel?: string } | null)?.channel ?? null,
    attemptsMade: 0,
    firstDelayHours: firstDelay,
  });
  return { started: true };
}

// ── Geração da mensagem de reengajamento ────────────────────

async function generateFollowupText(args: {
  ownerId: string;
  contactId: string;
  trigger: FollowupTrigger;
  angle: string | null;
  attemptNumber: number;
  maxAttempts: number;
  /** Texto vai para o atendente revisar e enviar (follow-up assistido). */
  assisted?: boolean;
}): Promise<string | null> {
  const { conversation_history, aiSummary } = await buildConversationContext(
    args.ownerId,
    args.contactId,
  );
  const context =
    args.trigger === "no_show"
      ? "Este lead agendou um horário mas NÃO compareceu."
      : "Este lead demonstrou interesse e parou de responder.";
  const angleLine = args.angle ? ` Contexto: ${args.angle}.` : "";
  const message = [
    "[INSTRUÇÃO DO SISTEMA — NÃO É MENSAGEM DO CLIENTE]",
    `${context}${angleLine}`,
    `Escreva UMA única mensagem curta e natural de reengajamento para reconquistar este lead, no seu tom de sempre. ${toneLine(args.attemptNumber, args.maxAttempts)}`,
    args.trigger === "no_show"
      ? "Reconheça de forma acolhedora que ele não conseguiu vir e ofereça remarcar."
      : "Puxe o assunto de onde parou.",
    args.assisted
      ? "Esta mensagem é uma SUGESTÃO para o atendente humano que está cuidando desta conversa: ele vai revisar e enviar. Leia o que ele já disse ao cliente (orçamento, prazo, desconto, o que ficou combinado) e continue de onde ele parou, sem contradizer nada e sem se apresentar como IA."
      : "",
    "Antes de escrever, confira a lista AGENDAMENTOS DESTE CLIENTE: se ele já tiver horário marcado, NÃO ofereça agendar nem remarcar e não fale como se o horário não existisse.",
    "Não repita mensagens anteriores, não use blocos JSON, não agende nada automaticamente. Responda somente com a mensagem a enviar.",
  ]
    .filter(Boolean)
    .join("\n");

  const ai = await runAiResponse({
    workspace_owner_id: args.ownerId,
    contact_id: args.contactId,
    message,
    conversation_history,
    ai_summary: aiSummary,
    proactive: true,
  });
  if (ai.action === "send_message" || ai.action === "send_out_of_hours") {
    const t = ai.response?.trim();
    return t && t.length > 0 ? t : null;
  }
  return null;
}

// ── Execução de uma tentativa (worker) ──────────────────────

async function runAttempt(ownerId: string, contactId: string, sequenceId: string): Promise<void> {
  const seq = await findActiveSequence(contactId);
  if (!seq || seq.id !== sequenceId) return; // já encerrada/venceu

  const ctx = await loadFollowupContext(ownerId);
  if (!ctx.config.enabled || !ctx.aiEnabled) {
    await setSequenceStatus(sequenceId, "stopped");
    return;
  }

  const { data: contact } = await supabaseAdmin
    .from("contacts")
    .select("id,name,phone,channel,last_direction,kanban_column,is_blocked,is_archived")
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .maybeSingle();
  if (!contact) {
    await setSequenceStatus(sequenceId, "stopped");
    return;
  }
  const c = contact as Record<string, unknown>;
  const col = String(c.kanban_column ?? "");
  if (c.is_blocked === true || c.is_archived === true || col === "resolved" || col === "archived") {
    await setSequenceStatus(sequenceId, "stopped");
    return;
  }
  // Cliente respondeu desde a última tentativa → venceu.
  if (c.last_direction === "inbound") {
    await setSequenceStatus(sequenceId, "won");
    await moveOutOfFollowupColumn(ownerId, contactId);
    return;
  }
  // Estado mudou desde que a sequência começou: agendou (venceu) ou voltou
  // para a fila humana (para). Com responsável, vira sugestão (abaixo).
  const decision = await contactDecision(ownerId, contactId, seq.trigger);
  if (decision.kind === "blocked") {
    if (decision.reason === "upcoming_appointment" || decision.reason === "customer") {
      await setSequenceStatus(sequenceId, "won");
      await moveOutOfFollowupColumn(ownerId, contactId);
    } else {
      await setSequenceStatus(sequenceId, "stopped");
    }
    return;
  }
  // Job atrasado ou janela mudou: se agora está fora do horário, reprograma
  // para a próxima janela em vez de mandar de madrugada. Não conta tentativa.
  const now = new Date();
  const allowedAt = nextAllowedSendTime(ctx.aiHours, ctx.tz, now, ctx.config.respectAiHours);
  if (allowedAt.getTime() > now.getTime()) {
    await requeueAttempt({
      ownerId,
      contactId,
      channel: (c.channel as string | null) ?? null,
      sequenceId,
      attempt: seq.attempts_made + 1,
      when: allowedAt,
    });
    return;
  }
  if (!(await shouldRunAi(ownerId))) {
    // Cota estourada: não insiste (o bloqueio já avisa o cliente do plano).
    await setSequenceStatus(sequenceId, "stopped");
    return;
  }

  // Conversa com atendente responsável: a IA não fala com o cliente — escreve
  // a sugestão e espera o atendente (onHumanOutbound conta a tentativa quando
  // ele mandar mensagem; descartar encerra). Sem próxima tentativa agendada.
  if (decision.kind === "assisted") {
    await createAssistedSuggestion(ownerId, contactId, seq);
    return;
  }

  const channel = parseContactChannel(c.channel as string | null);
  // Janela da Meta: QR (Evolution) não tem janela. Instagram/Facebook fora da
  // janela usam a tag HUMAN_AGENT (reabre até 7 dias). WhatsApp Cloud fora da
  // janela exige template UTILITY aprovado — ainda não há um para lead_followup,
  // então essa tentativa é pulada (contabilizada, sem enviar).
  let useHumanAgentTag = false;
  if (channel !== "whatsapp_evolution") {
    const inbound = await lastInboundAt(contactId);
    if (!isWithinCustomerCareWindow(inbound)) {
      if (channel === "instagram" || channel === "facebook") {
        useHumanAgentTag = true;
      } else {
        await afterAttempt(ctx, seq, ownerId, contactId, channel, /*sent*/ false);
        return;
      }
    }
  }

  const attemptNumber = seq.attempts_made + 1;
  const text = await generateFollowupText({
    ownerId,
    contactId,
    trigger: seq.trigger,
    angle: seq.angle,
    attemptNumber,
    maxAttempts: seq.max_attempts,
  });
  if (!text) {
    await afterAttempt(ctx, seq, ownerId, contactId, channel, false);
    return;
  }

  let sent = false;
  if (useHumanAgentTag) {
    // Instagram/Facebook fora da janela: envia com a tag HUMAN_AGENT.
    try {
      await sendZernioToContact({
        ownerUserId: ownerId,
        contactId,
        channel: channel as "instagram" | "facebook",
        text,
        sentBy: null,
        messageTag: "HUMAN_AGENT",
        messagingType: "MESSAGE_TAG",
      });
      sent = true;
    } catch (e) {
      console.warn("[lead-followup] envio HUMAN_AGENT falhou:", (e as Error)?.message ?? e);
    }
  } else {
    // Dentro da janela (ou QR): deliverCustomerMessage manda texto livre — a
    // própria mensagem gerada pela IA.
    const outcome = await deliverCustomerMessage({
      ownerUserId: ownerId,
      contactId,
      phone: (c.phone as string | null) ?? "",
      text,
    });
    if (outcome === "unavailable") throw new Error("whatsapp_disconnected");
    sent = outcome === "sent";
  }

  await afterAttempt(ctx, seq, ownerId, contactId, channel, sent);
}

/** Contabiliza a tentativa e agenda a próxima (ou encerra em exhausted). */
async function afterAttempt(
  ctx: FollowupContext,
  seq: { id: string; attempts_made: number; max_attempts: number },
  ownerId: string,
  contactId: string,
  channel: string,
  sent: boolean,
): Promise<void> {
  const attemptsMade = seq.attempts_made + 1;
  await supabaseAdmin
    .from("lead_followup_sequences")
    .update({
      attempts_made: attemptsMade,
      last_attempt_at: sent ? new Date().toISOString() : undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("id", seq.id);

  if (attemptsMade >= seq.max_attempts) {
    await setSequenceStatus(seq.id, "exhausted");
    return;
  }
  await scheduleAttempt({
    ctx,
    sequenceId: seq.id,
    ownerId,
    contactId,
    channel,
    attemptsMade,
    firstDelayHours: 0,
  });
}

async function lastInboundAt(contactId: string): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("created_at")
    .eq("contact_id", contactId)
    .eq("direction", "inbound")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const at = (data as { created_at?: string } | null)?.created_at;
  return typeof at === "string" ? at : null;
}

// ── Follow-up assistido (conversa com atendente) ────────────

/**
 * Gera a mensagem sugerida e guarda na sequência (suggestion_*). O card fica
 * na coluna Follow-up (urgent) e a conversa mostra a sugestão para o
 * atendente usar ou descartar. Sem as colunas (migration não aplicada) só
 * loga — não manda nada para o cliente.
 */
async function createAssistedSuggestion(
  ownerId: string,
  contactId: string,
  seq: ActiveSequence,
): Promise<void> {
  const text = await generateFollowupText({
    ownerId,
    contactId,
    trigger: seq.trigger,
    angle: seq.angle,
    attemptNumber: seq.attempts_made + 1,
    maxAttempts: seq.max_attempts,
    assisted: true,
  });
  if (!text) {
    console.warn("[lead-followup] sugestão vazia", { contactId });
    return;
  }
  const { error } = await supabaseAdmin
    .from("lead_followup_sequences")
    .update({
      suggestion_text: text,
      suggestion_at: new Date().toISOString(),
      suggestion_status: "pending",
      updated_at: new Date().toISOString(),
    })
    .eq("id", seq.id)
    .eq("owner_user_id", ownerId);
  if (error) {
    console.warn("[lead-followup] gravar sugestão falhou:", error.message);
    return;
  }
  await supabaseAdmin
    .from("contacts")
    .update({ kanban_column: "urgent", is_unread: true })
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .not("kanban_column", "in", "(resolved,archived)");
}

/**
 * Atendente mandou mensagem ao cliente. Duas coisas:
 *  - havia sugestão pendente → o atendente retomou: conta a tentativa e
 *    agenda a próxima (ou encerra em exhausted);
 *  - sem sequência ativa → arma a sonda de silêncio, para o follow-up
 *    (assistido) também valer em conversa que só o humano está tocando.
 * Best-effort: nunca derruba o envio.
 */
export async function onHumanOutbound(args: {
  ownerId: string;
  contactId: string;
  channel?: string | null;
}): Promise<void> {
  try {
    const { data } = await supabaseAdmin
      .from("lead_followup_sequences")
      .select("id,attempts_made,max_attempts,suggestion_status")
      .eq("contact_id", args.contactId)
      .eq("owner_user_id", args.ownerId)
      .eq("status", "active")
      .maybeSingle();
    const seq = data as {
      id: string;
      attempts_made: number;
      max_attempts: number;
      suggestion_status: string | null;
    } | null;
    if (!seq) {
      await scheduleGhostProbe(args);
      return;
    }
    if (seq.suggestion_status !== "pending") return;
    await supabaseAdmin
      .from("lead_followup_sequences")
      .update({ suggestion_status: "sent", updated_at: new Date().toISOString() })
      .eq("id", seq.id);
    await moveOutOfFollowupColumn(args.ownerId, args.contactId);
    const ctx = await loadFollowupContext(args.ownerId);
    await afterAttempt(ctx, seq, args.ownerId, args.contactId, args.channel ?? "", true);
  } catch (e) {
    console.warn("[lead-followup] onHumanOutbound falhou:", (e as Error)?.message ?? e);
  }
}

/** Atendente descartou a sugestão: encerra a sequência (ele decidiu não retomar). */
export async function dismissFollowupSuggestion(args: {
  ownerId: string;
  contactId: string;
}): Promise<{ ok: boolean }> {
  const { data } = await supabaseAdmin
    .from("lead_followup_sequences")
    .update({
      status: "stopped",
      suggestion_status: "dismissed",
      updated_at: new Date().toISOString(),
    })
    .eq("contact_id", args.contactId)
    .eq("owner_user_id", args.ownerId)
    .eq("status", "active")
    .eq("suggestion_status", "pending")
    .select("id");
  await cancelPendingFollowupJobs(args.contactId);
  await moveOutOfFollowupColumn(args.ownerId, args.contactId);
  return { ok: (data ?? []).length > 0 };
}

// ── Qualificação do lead (vendedor decide, IA sugere) ───────

/**
 * Grava a sugestão da IA no contato — só enquanto ninguém decidiu (status
 * "new"). Nunca muda o status. Caso óbvio → sugere desqualificar e marca se a
 * tentativa leve foi pulada; interesse claro → sugere qualificar.
 */
async function recordLeadSuggestion(
  ownerId: string,
  contactId: string,
  leadStatus: LeadStatus,
  intent: LeadIntent,
  skipped: boolean,
): Promise<void> {
  if (leadStatus !== "new") return;
  let suggestion: "qualified" | "disqualified" | null = null;
  if (intent.junk || intent.intent === "none") suggestion = "disqualified";
  else if (intent.qualified) suggestion = "qualified";
  if (!suggestion && !skipped) return;
  const { error } = await supabaseAdmin
    .from("contacts")
    .update({
      lead_suggestion: suggestion,
      lead_suggestion_reason: (intent.reason || intent.angle || "").slice(0, 300) || null,
      lead_suggestion_at: new Date().toISOString(),
      lead_suggestion_skipped: skipped,
    })
    .eq("id", contactId)
    .eq("owner_user_id", ownerId)
    .eq("lead_status", "new");
  if (error) console.warn("[lead] gravar sugestão falhou:", error.message);
}

/**
 * Sugestão vinda da própria resposta da IA na conversa (LEAD_JSON). Mesma
 * regra: só grava enquanto o status é "new"; nunca decide.
 */
export async function recordLeadSuggestionFromChat(args: {
  ownerId: string;
  contactId: string;
  suggestion: "qualified" | "disqualified";
  reason: string;
}): Promise<void> {
  try {
    const { error } = await supabaseAdmin
      .from("contacts")
      .update({
        lead_suggestion: args.suggestion,
        lead_suggestion_reason: args.reason.slice(0, 300) || null,
        lead_suggestion_at: new Date().toISOString(),
        lead_suggestion_skipped: false,
      })
      .eq("id", args.contactId)
      .eq("owner_user_id", args.ownerId)
      .eq("lead_status", "new");
    if (error) console.warn("[lead] sugestão da conversa falhou:", error.message);
  } catch (e) {
    console.warn("[lead] sugestão da conversa falhou:", (e as Error)?.message ?? e);
  }
}

/**
 * Vendedor marca o status. Desqualificar encerra na hora qualquer follow-up
 * em andamento. Qualificar/voltar para novo não dispara nada sozinho — a
 * sonda de silêncio segue normal. "customer" é automático (trigger no banco).
 */
export async function setLeadStatus(args: {
  ownerId: string;
  contactId: string;
  userId: string;
  status: "new" | "qualified" | "disqualified";
  reason?: string | null;
}): Promise<{ ok: boolean }> {
  const { data, error } = await supabaseAdmin
    .from("contacts")
    .update({
      lead_status: args.status,
      lead_status_reason: args.reason?.trim() ? args.reason.trim().slice(0, 300) : null,
      lead_status_source: "human",
      lead_status_by: args.userId,
      lead_status_at: new Date().toISOString(),
      lead_suggestion: null,
      lead_suggestion_reason: null,
      lead_suggestion_skipped: false,
    })
    .eq("id", args.contactId)
    .eq("owner_user_id", args.ownerId)
    .select("id");
  if (error || !data?.length) {
    if (error) console.warn("[lead] setLeadStatus falhou:", error.message);
    return { ok: false };
  }
  if (args.status === "disqualified") {
    await supabaseAdmin
      .from("lead_followup_sequences")
      .update({ status: "stopped", updated_at: new Date().toISOString() })
      .eq("contact_id", args.contactId)
      .eq("owner_user_id", args.ownerId)
      .eq("status", "active");
    await cancelPendingFollowupJobs(args.contactId);
    await moveOutOfFollowupColumn(args.ownerId, args.contactId);
  }
  return { ok: true };
}

/**
 * Vendedor ignorou a sugestão da IA. Se a IA tinha pulado a tentativa leve e
 * o vendedor pediu "enviar mesmo assim", começa a sequência sem o filtro.
 */
export async function dismissLeadSuggestion(args: {
  ownerId: string;
  contactId: string;
  sendAttempt?: boolean;
}): Promise<{ ok: boolean; started?: boolean }> {
  const { error } = await supabaseAdmin
    .from("contacts")
    .update({
      lead_suggestion: null,
      lead_suggestion_reason: null,
      lead_suggestion_skipped: false,
    })
    .eq("id", args.contactId)
    .eq("owner_user_id", args.ownerId);
  if (error) return { ok: false };
  if (!args.sendAttempt) return { ok: true };
  const r = await startFollowupSequence({
    ownerId: args.ownerId,
    contactId: args.contactId,
    trigger: "ghosted",
    firstDelayHours: 0,
    force: true,
  });
  return { ok: true, started: r.started };
}

/** Desfaz o "pediu para não ser contatado" (falso positivo da palavra-chave). */
export async function reactivateFollowup(args: {
  ownerId: string;
  contactId: string;
}): Promise<{ ok: boolean }> {
  const { error } = await supabaseAdmin
    .from("contacts")
    .update({ followup_opted_out_at: null, followup_optout_text: null })
    .eq("id", args.contactId)
    .eq("owner_user_id", args.ownerId);
  return { ok: !error };
}

// ── Entradas públicas ───────────────────────────────────────

export type LeadFollowupJobPayload = {
  mode: "probe" | "attempt";
  sequence_id?: string;
  attempt?: number;
};

/** Worker: processa 1 job job_type='lead_followup'. */
export async function runLeadFollowupJob(args: {
  workspaceOwnerId: string;
  contactId: string;
  payload: LeadFollowupJobPayload;
}): Promise<void> {
  const { workspaceOwnerId, contactId, payload } = args;
  if (!contactId) return;
  if (payload?.mode === "probe") {
    await runProbe(workspaceOwnerId, contactId);
    return;
  }
  const sequenceId = payload?.sequence_id;
  if (!sequenceId) return;
  await runAttempt(workspaceOwnerId, contactId, sequenceId);
}

/**
 * Chamado quando chega mensagem do cliente: encerra a perseguição na hora.
 * Opt-out para de vez (stopped); resposta normal = venceu (won). Também cancela
 * a sonda de silêncio pendente. Best-effort.
 */
export async function onInboundFollowup(args: {
  ownerId: string;
  contactId: string;
  text: string | null;
}): Promise<void> {
  try {
    const seq = await findActiveSequence(args.contactId);
    // Cancela sonda/tentativas pendentes de qualquer jeito (o cliente falou).
    await cancelPendingFollowupJobs(args.contactId);
    if (!seq) return;
    const ctx = await loadFollowupContext(args.ownerId);
    const optedOut = isOptOut(args.text, ctx.config.optoutKeywords);
    await setSequenceStatus(seq.id, optedOut ? "stopped" : "won");
    if (optedOut) {
      // Grava no contato: o follow-up não recomeça na próxima vez que ele
      // sumir. O vendedor vê o aviso e pode reativar (falso positivo).
      await supabaseAdmin
        .from("contacts")
        .update({
          followup_opted_out_at: new Date().toISOString(),
          followup_optout_text: (args.text ?? "").slice(0, 300),
        })
        .eq("id", args.contactId)
        .eq("owner_user_id", args.ownerId);
    }
    await moveOutOfFollowupColumn(args.ownerId, args.contactId);
  } catch (e) {
    console.warn("[lead-followup] onInboundFollowup falhou:", (e as Error)?.message ?? e);
  }
}
