import { GoogleGenAI } from "@google/genai";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { loadGeminiCredentials } from "@/lib/ai-credentials.server";
import { withGeminiSlot } from "@/lib/gemini-slot";
import { loadWorkspaceEntitlement } from "@/lib/workspace-capabilities.server";
import { type ProductPlanId } from "@/lib/workspace-plan";
import {
  type SupportTicketMessageRow,
  type SupportTicketRow,
} from "@/features/support/support-ticket-row";
import {
  SUPPORT_TICKET_CATEGORIES,
  canTransition,
  type SupportTicketCategory,
} from "@/lib/support-ticket-transitions";
import {
  countUserTurns,
  deveEscalarAposRag,
  type SupportSentimento,
} from "@/lib/support-escalate";
import { searchSupportKb } from "@/lib/support-kb.server";
import { chatLanguageInstruction, loadOwnerI18n } from "@/lib/workspace-i18n.server";
import { t, type UiLocale } from "@/i18n";
import { notifySupportEvent } from "@/lib/support-notifications.server";
import {
  applyTicketTransition,
  listMessagesForTicket,
  loadAnyTicket,
} from "@/lib/support-tickets.server";
import {
  RetryableJobError,
  httpStatusFromErrorMessage,
  retryableErrorFromHttp,
} from "@/lib/job-retry";

function supportPlanLabel(plan: ProductPlanId, locale: UiLocale): string {
  if (plan === "recepcao") return t(locale, "support.planRecepcao");
  if (plan === "operacao") return t(locale, "support.planOperacao");
  return t(locale, "support.planComecar");
}

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    resposta: { type: "STRING" },
    confianca: { type: "NUMBER" },
    sentimento: { type: "STRING", enum: ["positivo", "neutro", "negativo"] },
    categoriaSugerida: {
      type: "STRING",
      enum: [...SUPPORT_TICKET_CATEGORIES],
    },
    deveEscalarSugestao: { type: "BOOLEAN" },
    bugCritico: { type: "BOOLEAN" },
  },
  required: [
    "resposta",
    "confianca",
    "sentimento",
    "categoriaSugerida",
    "deveEscalarSugestao",
    "bugCritico",
  ],
};

const SUMMARY_SCHEMA = {
  type: "OBJECT",
  properties: { resumo: { type: "STRING" } },
  required: ["resumo"],
};

export type SupportAgentJson = {
  resposta: string;
  confianca: number;
  sentimento: SupportSentimento;
  categoriaSugerida: SupportTicketCategory;
  deveEscalarSugestao: boolean;
  bugCritico: boolean;
};

function rethrowGemini(e: unknown): never {
  const msg = e instanceof Error ? e.message : String(e);
  const status =
    httpStatusFromErrorMessage(msg) ??
    (/\b429\b/.test(msg) ? 429 : /\b50[03]\b/.test(msg) ? 503 : null);
  if (status != null) {
    const retry = retryableErrorFromHttp(status);
    if (retry) throw retry;
  }
  throw e instanceof Error ? e : new Error(msg);
}

function clampConfianca(n: unknown): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return 0.4;
  return Math.min(1, Math.max(0, v));
}

function asSentimento(v: unknown): SupportSentimento {
  return v === "positivo" || v === "negativo" ? v : "neutro";
}

function asCategoria(v: unknown): SupportTicketCategory {
  return SUPPORT_TICKET_CATEGORIES.includes(v as SupportTicketCategory)
    ? (v as SupportTicketCategory)
    : "outro";
}

function parseAgentJson(raw: string): SupportAgentJson {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    throw new Error("Gemini retornou JSON inválido no suporte");
  }
  const resposta = typeof parsed.resposta === "string" ? parsed.resposta.trim() : "";
  if (!resposta) throw new Error("Gemini retornou resposta vazia");
  return {
    resposta,
    confianca: clampConfianca(parsed.confianca),
    sentimento: asSentimento(parsed.sentimento),
    categoriaSugerida: asCategoria(parsed.categoriaSugerida),
    deveEscalarSugestao: parsed.deveEscalarSugestao === true,
    bugCritico: parsed.bugCritico === true,
  };
}

async function insertIaMessage(ticketId: string, content: string): Promise<void> {
  const { error } = await supabaseAdmin.from("support_ticket_messages").insert({
    ticket_id: ticketId,
    author_type: "ia",
    author_id: null,
    content,
    internal: false,
  });
  if (error) throw new Error(error.message);
}

function lastUserText(messages: SupportTicketMessageRow[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].author_type === "usuario") return messages[i].content;
  }
  return "";
}

function historyBlock(messages: SupportTicketMessageRow[]): string {
  return messages
    .filter((m) => m.author_type !== "sistema")
    .map((m) => {
      const who =
        m.author_type === "usuario" ? "Cliente" : m.author_type === "ia" ? "IA" : "Agente";
      return `${who}: ${m.content}`;
    })
    .join("\n");
}

async function generateJson<T>(prompt: string, schema: unknown, parse: (text: string) => T): Promise<T> {
  const creds = await loadGeminiCredentials();
  const client = new GoogleGenAI({ apiKey: creds.apiKey });
  let text = "";
  try {
    const response = await withGeminiSlot(() =>
      client.models.generateContent({
        model: creds.model,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          responseSchema: schema as any,
          temperature: 0.3,
        },
      }),
    );
    text = (response as { text?: string }).text ?? "";
  } catch (e) {
    rethrowGemini(e);
  }
  if (!text.trim()) throw new Error("Gemini retornou vazio no suporte");
  return parse(text);
}

function buildSupportPrompt(opts: {
  ticket: SupportTicketRow;
  entitlementLabel: string;
  subscriptionStatus: string;
  rag: string;
  history: string;
  uiLocale: UiLocale;
}): string {
  return [
    "Você é o suporte do produto ChatZen (https://www.chatzen.online), SaaS de WhatsApp comercial com IA.",
    `${chatLanguageInstruction(opts.uiLocale)} Tom: calmo, direto. Não se apresente de novo a cada turno.`,
    "Não invente preço, desconto, prazo de implantação nem garantia além do que está no contexto/RAG.",
    "Se não souber, diga que vai encaminhar para um humano. Não fale do código-fonte nem de infra interna.",
    "A secretária de IA do inbox do cliente (WhatsApp) é outro sistema; você atende o DONO do workspace sobre o produto ChatZen.",
    "",
    `Plano do workspace: ${opts.entitlementLabel}. Status da assinatura: ${opts.subscriptionStatus}.`,
    `Ticket: assunto="${opts.ticket.subject}"; categoria=${opts.ticket.category}; prioridade=${opts.ticket.priority}.`,
    opts.rag ? `Trechos da base de conhecimento:\n${opts.rag}` : "Base de conhecimento: nenhum trecho relevante.",
    "",
    "Histórico:",
    opts.history || "(vazio)",
    "",
    "Responda só o JSON pedido. confianca é 0 a 1.",
    "Se os trechos da base respondem (plano, preço, garantia, horário, WhatsApp, Instagram, ticket), responda com eles. deveEscalarSugestao=false nesses casos.",
    "deveEscalarSugestao=true só se: o cliente pediu humano; você NÃO tem a resposta nos trechos; é estorno/atraso/cobrança contestada; bug grave; ou reclamação forte.",
  ].join("\n");
}

async function generateHandoffSummary(opts: {
  ticket: SupportTicketRow;
  entitlementLabel: string;
  history: string;
}): Promise<string> {
  const prompt = [
    "Resuma este atendimento de suporte ChatZen em até 5 linhas para um agente humano assumir.",
    "Inclua: problema relatado, o que já foi tentado, plano e status da conta, dados relevantes.",
    `Assunto: ${opts.ticket.subject}. Categoria: ${opts.ticket.category}. Plano: ${opts.entitlementLabel}.`,
    "Histórico:",
    opts.history,
  ].join("\n");
  try {
    const parsed = await generateJson(prompt, SUMMARY_SCHEMA, (text) => {
      const j = JSON.parse(text) as { resumo?: string };
      return (j.resumo ?? "").trim();
    });
    return parsed || `${opts.ticket.subject} (${opts.ticket.category})`;
  } catch (e) {
    if (e instanceof RetryableJobError) throw e;
    console.warn("[support-agent] resumo falhou:", e instanceof Error ? e.message : e);
    return `${opts.ticket.subject} (${opts.ticket.category})`;
  }
}

export async function processSupportAiReplyJob(opts: {
  workspaceOwnerId: string;
  ticketId: string;
}): Promise<void> {
  let ticket = await loadAnyTicket(opts.ticketId);
  if (ticket.owner_user_id !== opts.workspaceOwnerId) {
    throw new Error("Ticket de outro workspace no job de suporte");
  }
  if (ticket.status !== "em_atendimento_ia" && ticket.status !== "reaberto") {
    return;
  }
  if (ticket.status === "reaberto" && canTransition("reaberto", "em_atendimento_ia")) {
    ticket = await applyTicketTransition({ ticket, to: "em_atendimento_ia" });
  }

  const messages = await listMessagesForTicket(ticket.id, { includeInternal: false });
  const userText = lastUserText(messages);
  const ownerI18n = await loadOwnerI18n(ticket.owner_user_id);
  const ragHits = await searchSupportKb(`${ticket.subject} ${userText}`, 5, ownerI18n.uiLocale);
  const rag = ragHits.map((h) => `### ${h.title}\n${h.content}`).join("\n\n");
  const entitlement = await loadWorkspaceEntitlement(ticket.owner_user_id);
  const entitlementLabel = supportPlanLabel(entitlement.plan, ownerI18n.uiLocale);
  const subscriptionStatus = entitlement.subscriptionStatus || "desconhecido";
  const history = historyBlock(messages);

  const agent = await generateJson(
    buildSupportPrompt({
      ticket,
      entitlementLabel,
      subscriptionStatus,
      rag,
      history,
      uiLocale: ownerI18n.uiLocale,
    }),
    RESPONSE_SCHEMA,
    parseAgentJson,
  );

  const escalate = deveEscalarAposRag({
    lastUserText: userText,
    deveEscalarSugestao: agent.deveEscalarSugestao,
    confianca: agent.confianca,
    userTurnCount: countUserTurns(messages),
    category: ticket.category,
    priority: ticket.priority,
    bugCritico: agent.bugCritico,
    sentimento: agent.sentimento,
    ragHitCount: ragHits.length,
  });
  console.info("[support-agent]", {
    ticketId: ticket.id,
    escalate,
    sugestao: agent.deveEscalarSugestao,
    confianca: agent.confianca,
    rag: ragHits.length,
    sentimento: agent.sentimento,
  });

  const recipients = [ticket.opened_by, ticket.owner_user_id].filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );

  if (escalate) {
    const summary = await generateHandoffSummary({ ticket, entitlementLabel, history });
    if (canTransition(ticket.status, "escalado")) {
      ticket = await applyTicketTransition({
        ticket,
        to: "escalado",
        extra: {
          ai_summary: summary,
          ai_confidence: agent.confianca,
          category: agent.categoriaSugerida !== "outro" ? agent.categoriaSugerida : ticket.category,
        },
      });
    } else {
      await supabaseAdmin
        .from("support_tickets")
        .update({ ai_summary: summary, ai_confidence: agent.confianca })
        .eq("id", ticket.id)
        .eq("owner_user_id", ticket.owner_user_id);
    }
    await insertIaMessage(ticket.id, t(ownerI18n.uiLocale, "support.handoffHuman"));
    await notifySupportEvent({
      ticketId: ticket.id,
      kind: "escalated",
      title: t(ownerI18n.uiLocale, "support.notifyEscalated"),
      body: ticket.subject,
      userIds: recipients,
      notifySuperAdmins: true,
    });
    return;
  }

  await supabaseAdmin
    .from("support_tickets")
    .update({
      ai_confidence: agent.confianca,
      ...(ticket.category === "outro" && agent.categoriaSugerida !== "outro"
        ? { category: agent.categoriaSugerida }
        : {}),
    })
    .eq("id", ticket.id)
    .eq("owner_user_id", ticket.owner_user_id);
  await insertIaMessage(ticket.id, agent.resposta);
  await notifySupportEvent({
    ticketId: ticket.id,
    kind: "ia_reply",
    title: t(ownerI18n.uiLocale, "support.notifyIaReply"),
    body: agent.resposta.slice(0, 140),
    userIds: recipients,
  });
}
