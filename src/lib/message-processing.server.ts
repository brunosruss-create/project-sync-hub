import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { evo } from "@/lib/evolution.server";
import { runAiResponse, type AiRunResult } from "@/lib/ai-respond.server";
import { getContactAiSummary, maybeUpdateAiSummary } from "@/lib/ai-summary";
import { renderTemplate } from "@/lib/message-templates";
// Import estático (e não dinâmico dentro do if) porque o `vi.mock` dos testes é
// içado e só intercepta a resolução do módulo no topo.
import { pickNextAgent } from "@/lib/rotation.server";
import { shouldRunAi } from "@/lib/workspace-capabilities.server";
import {
  AI_LIVE_HISTORY_MAX,
  AI_SUMMARY_THRESHOLD,
  rowsToLiveHistory,
} from "@/lib/ai-conversation-context";
import { sendZernioToContact } from "@/lib/zernio.server";
import { advanceKanbanOnOutbound, patchContactKanban } from "@/lib/kanban-contact.server";
import { scheduleGhostProbe } from "@/lib/lead-followup.server";
import {
  RetryableJobError,
  httpStatusFromErrorMessage,
  retryAfterMsFromHttp,
} from "@/lib/job-retry";

export type MessageJobPayload = {
  phone: string;
  pushName: string | null;
  mediaType: "text" | "audio" | "image";
  caption: string;
  mediaUrl?: string | null;
  mediaMime?: string | null;
  waMessageId?: string | null;
};

export type MessageJobInput = {
  workspaceOwnerId: string;
  contactId: string;
  instanceName: string;
  payload: MessageJobPayload;
};

const TYPING_BASE_MS = 1000;
const TYPING_MS_PER_50_CHARS = 1000;
const TYPING_MAX_MS = 12_000;

// Evita responder em milissegundos (sinal claro de robô pro WhatsApp):
// mostra "digitando..." e espera um tempo proporcional ao tamanho do texto,
// como uma pessoa digitando de verdade faria.
function computeTypingDelayMs(text: string): number {
  const extra = Math.floor(text.length / 50) * TYPING_MS_PER_50_CHARS;
  return Math.min(TYPING_BASE_MS + extra, TYPING_MAX_MS);
}

async function simulateTyping(instanceName: string, phone: string, text: string) {
  const delayMs = computeTypingDelayMs(text);
  try {
    await evo.sendPresence(instanceName, { number: phone, presence: "composing", delay: delayMs });
  } catch (e: any) {
    console.warn("[evolution presence] sendPresence falhou:", e?.message ?? e);
  }
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function maybeSendWelcomeMessage(
  ownerUserId: string,
  contactId: string,
  instanceName: string,
  phone: string,
  pushName: string | null,
) {
  // Canais Zernio não usam presença (composing) do Evolution e a saudação da IA
  // já é integrada quando habilitada — pula o welcome estático aqui.
  if (instanceName.startsWith("zernio:")) return;
  try {
    const { data: profileWelcome } = await supabaseAdmin
      .from("profiles")
      .select("welcome_message,welcome_message_enabled,business_name,ai_enabled")
      .eq("id", ownerUserId)
      .maybeSingle();
    const rawWelcome = (profileWelcome as any)?.welcome_message?.trim?.();
    const welcomeEnabled = (profileWelcome as any)?.welcome_message_enabled === true;
    const aiEnabled = (profileWelcome as any)?.ai_enabled === true;
    // Quando a IA está ativa, ela mesma faz a saudação (com nome do
    // assistente + negócio). Suprimimos o welcome estático para evitar
    // duas saudações duplicadas e contraditórias.
    if (!welcomeEnabled || !rawWelcome || aiEnabled) return;

    const { count: outboundCount } = await supabaseAdmin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("contact_id", contactId)
      .eq("direction", "outbound");
    if ((outboundCount ?? 0) !== 0) return;

    const welcomeText = renderTemplate(rawWelcome, {
      cliente: pushName ?? "",
      negocio: (profileWelcome as any)?.business_name ?? "nosso estabelecimento",
    });
    let waMessageId: string | null = null;
    try {
      await simulateTyping(instanceName, phone, welcomeText);
      const r: any = await evo.sendText(instanceName, { number: phone, text: welcomeText });
      waMessageId = r?.key?.id ?? r?.messageId ?? null;
    } catch (e: any) {
      console.error("[evolution welcome] sendText falhou:", e?.message ?? e);
    }
    await supabaseAdmin.from("messages").insert({
      owner_user_id: ownerUserId,
      contact_id: contactId,
      direction: "outbound",
      content: welcomeText,
      message_type: "text",
      status: "sent",
      whatsapp_message_id: waMessageId,
      is_ai: true,
    });
    await supabaseAdmin
      .from("contacts")
      .update({
        last_message: welcomeText,
        last_message_at: new Date().toISOString(),
        last_direction: "outbound",
      })
      .eq("id", contactId);
  } catch (e: any) {
    console.error("[evolution welcome] erro:", e?.message ?? e);
  }
}

export async function buildConversationContext(ownerUserId: string, contactId: string) {
  // `is_internal` NÃO pode faltar aqui: nota interna é anotação privada da
  // equipe e rowsToLiveHistory trata tudo que não é inbound como "assistant"
  // — sem este filtro a IA leria a nota como fala própria e poderia
  // repeti-la ao cliente no WhatsApp.
  //
  // Falha FECHADA de propósito: se a coluna ainda não existe no banco
  // (migration não aplicada), devolvemos histórico vazio em vez de refazer a
  // query sem o filtro. Perder contexto degrada a resposta; vazar nota privada
  // para o cliente é irreversível.
  const { data: history, error: historyError } = await supabaseAdmin
    .from("messages")
    .select("direction,content,message_type,created_at")
    .eq("owner_user_id", ownerUserId)
    .eq("contact_id", contactId)
    .eq("is_internal", false)
    .order("created_at", { ascending: false })
    .limit(AI_LIVE_HISTORY_MAX + 1);
  if (historyError) {
    console.error(
      "[ai-context] histórico não carregado, seguindo SEM contexto (nunca sem o filtro de nota):",
      historyError.message,
    );
  }
  const conversation_history = rowsToLiveHistory((history ?? []).slice().reverse());

  // ── Memória de longo prazo: resumo + sumarização em background ──
  // Mesmo filtro do histórico acima, e não por higiene: este count é o gatilho
  // do resumo (AI_SUMMARY_THRESHOLD) e é comparado em ai-summary.ts com o total
  // já resumido. Se as duas contas usarem definições diferentes de "mensagem",
  // o refresh do resumo desanda.
  const { count: totalCount } = await supabaseAdmin
    .from("messages")
    .select("id", { count: "exact", head: true })
    .eq("owner_user_id", ownerUserId)
    .eq("contact_id", contactId)
    .eq("is_internal", false);
  const aiSummary = await getContactAiSummary(contactId, ownerUserId);
  if (totalCount && totalCount > AI_SUMMARY_THRESHOLD) {
    maybeUpdateAiSummary(contactId, ownerUserId, totalCount).catch((err) =>
      console.error("[ai-summary]", err?.message ?? err),
    );
  }

  return { conversation_history, aiSummary };
}

export async function sendAiReplyAndPersist(
  instanceName: string,
  ownerUserId: string,
  contactId: string,
  phone: string,
  ai: AiRunResult,
  logPrefix: string,
) {
  if (ai.action === "error") {
    const status = httpStatusFromErrorMessage(ai.error ?? "");
    const delay = status != null ? retryAfterMsFromHttp(status) : null;
    if (delay != null) {
      throw new RetryableJobError(ai.error ?? `HTTP ${status}`, delay);
    }
    throw new Error(ai.error?.trim() || "IA falhou sem resposta");
  }
  if (
    ai.action === "send_message" ||
    ai.action === "send_out_of_hours" ||
    ai.action === "transfer_to_human"
  ) {
    const responseText = ai.response?.trim();
    const isTransfer = ai.action === "transfer_to_human";
    // Transferência sem texto (mensagem desligada): ainda move o card.
    if (!responseText && !isTransfer) return;

    // Roteamento por canal: instance_name "zernio:<channel>" (gravado pelo
    // webhook da Zernio ao enfileirar) → API oficial (WhatsApp Cloud/Instagram).
    // Qualquer outro valor → Evolution (fluxo antigo, intocado).
    if (responseText) {
      if (instanceName.startsWith("zernio:")) {
        const channel = instanceName.slice("zernio:".length) as
          | "whatsapp_cloud"
          | "instagram"
          | "facebook";
        try {
          // sendZernioToContact já persiste a mensagem (com is_ai quando sentBy=null).
          await sendZernioToContact({
            ownerUserId,
            contactId,
            channel,
            text: responseText,
            sentBy: null,
          });
        } catch (e: any) {
          console.error(`[${logPrefix}] envio Zernio falhou:`, e?.message ?? e);
        }
      } else {
        let waMessageId: string | null = null;
        try {
          await simulateTyping(instanceName, phone, responseText);
          const r: any = await evo.sendText(instanceName, { number: phone, text: responseText });
          waMessageId = r?.key?.id ?? r?.messageId ?? null;
        } catch (e: any) {
          console.error(`[${logPrefix}] sendText falhou:`, e?.message ?? e);
        }
        await supabaseAdmin.from("messages").insert({
          owner_user_id: ownerUserId,
          contact_id: contactId,
          direction: "outbound",
          content: responseText,
          message_type: "text",
          status: "sent",
          whatsapp_message_id: waMessageId,
          is_ai: true,
        });
      }
    }

    const afterReply: Record<string, unknown> = {
      last_message_at: new Date().toISOString(),
      last_direction: "outbound",
    };
    if (responseText) afterReply.last_message = responseText;
    if (isTransfer) {
      let assigned: string | null = null;
      try {
        assigned = await pickNextAgent(ownerUserId);
      } catch (e: any) {
        console.warn(`[${logPrefix}] rodízio falhou, seguindo sem atribuir:`, e?.message ?? e);
      }
      afterReply.kanban_column = "waiting_human";
      afterReply.is_unread = true;
      if (assigned) afterReply.assigned_agent_id = assigned;
      await patchContactKanban(contactId, afterReply);
      // Modo coleta: o resumo do pedido fica como nota interna na conversa,
      // para o atendente não precisar reler tudo. Nunca vai ao cliente.
      const note = ai.action === "transfer_to_human" ? ai.handoff_note?.trim() : "";
      if (note) {
        const { error: noteErr } = await supabaseAdmin.from("messages").insert({
          owner_user_id: ownerUserId,
          contact_id: contactId,
          content: note,
          is_internal: true,
          direction: "system",
          message_type: "system",
          status: "sent",
          is_ai: false,
          sent_by: null,
          whatsapp_message_id: null,
        });
        if (noteErr) console.warn(`[${logPrefix}] nota de resumo falhou:`, noteErr.message);
      }
    } else {
      await advanceKanbanOnOutbound(contactId, "ai", afterReply);
      // A IA respondeu e agora espera o cliente: (re)arma a sonda de silêncio
      // do resgate de lead. Best-effort — nunca derruba o envio.
      if (responseText) {
        const channel = instanceName.startsWith("zernio:")
          ? instanceName.slice("zernio:".length)
          : null;
        await scheduleGhostProbe({ ownerId: ownerUserId, contactId, channel });
      }
    }
  } else {
    console.log(`[${logPrefix}] skipped`, ai);
  }
}

async function processTextJob(job: MessageJobInput) {
  const { workspaceOwnerId, contactId, instanceName, payload } = job;
  const { phone, pushName, caption, waMessageId } = payload;

  await maybeSendWelcomeMessage(workspaceOwnerId, contactId, instanceName, phone, pushName);

  try {
    if (!(await shouldRunAi(workspaceOwnerId))) {
      await patchContactKanban(contactId, {
        kanban_column: "waiting_human",
        is_unread: true,
      });
      return;
    }
    const { conversation_history, aiSummary } = await buildConversationContext(
      workspaceOwnerId,
      contactId,
    );
    const ai = await runAiResponse({
      workspace_owner_id: workspaceOwnerId,
      contact_id: contactId,
      message: caption,
      conversation_history,
      ai_summary: aiSummary,
      wa_message_id: waMessageId ?? null,
      contact_name: pushName ?? null,
      contact_phone: phone,
    });
    await sendAiReplyAndPersist(
      instanceName,
      workspaceOwnerId,
      contactId,
      phone,
      ai,
      "evolution ai",
    );
  } catch (e: any) {
    console.error("[evolution ai] erro:", e?.message ?? e);
    throw e;
  }
}

async function processAudioJob(job: MessageJobInput) {
  const { workspaceOwnerId, contactId, instanceName, payload } = job;
  const { phone, pushName, caption, mediaUrl, mediaMime, waMessageId } = payload;
    if (!mediaUrl) return;

    try {
      if (!(await shouldRunAi(workspaceOwnerId))) {
        await patchContactKanban(contactId, {
          kanban_column: "waiting_human",
          is_unread: true,
        });
        return;
      }
      const audioResp = await fetch(mediaUrl);
    if (!audioResp.ok) {
      console.error("[evolution ai audio] download falhou:", audioResp.status);
      return;
    }
    const buf = new Uint8Array(await audioResp.arrayBuffer());
    const MAX_BYTES = 15 * 1024 * 1024;
    if (buf.byteLength > MAX_BYTES) {
      console.warn("[evolution ai audio] arquivo grande, ignorando", buf.byteLength);
      return;
    }
    let bin = "";
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
    const b64 = btoa(bin);
    const rawMime = (mediaMime ?? "audio/ogg").toLowerCase();
    const mime = rawMime.startsWith("audio/ogg")
      ? "audio/ogg"
      : rawMime.split(";")[0].trim() || "audio/ogg";

    const { conversation_history, aiSummary } = await buildConversationContext(
      workspaceOwnerId,
      contactId,
    );
    const ai = await runAiResponse({
      workspace_owner_id: workspaceOwnerId,
      contact_id: contactId,
      message: caption?.trim() || "[áudio do cliente]",
      conversation_history,
      ai_summary: aiSummary,
      wa_message_id: waMessageId ?? null,
      contact_name: pushName ?? null,
      contact_phone: phone,
      audio: { data: b64, mimeType: mime },
    });
    await sendAiReplyAndPersist(
      instanceName,
      workspaceOwnerId,
      contactId,
      phone,
      ai,
      "evolution ai audio",
    );
  } catch (e: any) {
    console.error("[evolution ai audio] erro:", e?.message ?? e);
    throw e;
  }
}

async function processImageJob(job: MessageJobInput) {
  const { workspaceOwnerId, contactId, instanceName, payload } = job;
  const { phone, pushName, caption, mediaUrl, mediaMime, waMessageId } = payload;
  if (!mediaUrl) return;

  await maybeSendWelcomeMessage(workspaceOwnerId, contactId, instanceName, phone, pushName);

  try {
    if (!(await shouldRunAi(workspaceOwnerId))) {
      await patchContactKanban(contactId, {
        kanban_column: "waiting_human",
        is_unread: true,
      });
      return;
    }
    const imgResp = await fetch(mediaUrl);
    if (!imgResp.ok) {
      console.error("[evolution ai image] download falhou:", imgResp.status);
      return;
    }
    const buf = new Uint8Array(await imgResp.arrayBuffer());
    const MAX_BYTES = 15 * 1024 * 1024;
    if (buf.byteLength > MAX_BYTES) {
      console.warn("[evolution ai image] arquivo grande, ignorando", buf.byteLength);
      return;
    }
    let bin = "";
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
    const b64 = btoa(bin);
    // Gemini aceita jpeg/png/webp/heic/heif. WhatsApp manda quase sempre jpeg.
    const mime = (mediaMime ?? "image/jpeg").split(";")[0].trim() || "image/jpeg";

    const { conversation_history, aiSummary } = await buildConversationContext(
      workspaceOwnerId,
      contactId,
    );
    const ai = await runAiResponse({
      workspace_owner_id: workspaceOwnerId,
      contact_id: contactId,
      message: caption?.trim() || "[imagem do cliente]",
      conversation_history,
      ai_summary: aiSummary,
      wa_message_id: waMessageId ?? null,
      contact_name: pushName ?? null,
      contact_phone: phone,
      image: { data: b64, mimeType: mime },
    });
    await sendAiReplyAndPersist(
      instanceName,
      workspaceOwnerId,
      contactId,
      phone,
      ai,
      "evolution ai image",
    );
  } catch (e: any) {
    console.error("[evolution ai image] erro:", e?.message ?? e);
    throw e;
  }
}

/** Processa 1 job da fila `message_jobs`: gera e envia a resposta da IA. */
export async function processMessageJob(job: MessageJobInput): Promise<void> {
  if (job.payload.mediaType === "text") {
    await processTextJob(job);
  } else if (job.payload.mediaType === "audio") {
    await processAudioJob(job);
  } else if (job.payload.mediaType === "image") {
    await processImageJob(job);
  }
}
