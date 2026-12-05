// Worker de fila assíncrona pro processamento de mensagens do WhatsApp.
// Processo Node long-running (não roda como função serverless) — pensado
// pra rodar 24/7 no mesmo projeto Railway da Evolution API.
// Consome public.message_jobs (enfileirada pelo webhook em
// src/routes/api/public/evolution.$instanceId.ts) e chama processMessageJob
// (src/lib/message-processing.server.ts) fora do request HTTP do webhook.
//
// Rodar com: npm run worker  (usa tsx, resolve os aliases @/* do tsconfig.json)
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { processMessageJob, type MessageJobPayload } from "@/lib/message-processing.server";
import { initSentry, captureException } from "@/lib/sentry.server";
import { sendCsatSurvey } from "@/lib/csat.server";
import { sendBookingReminder } from "@/lib/booking-reminder.server";
import { runScheduledSend, type ScheduledSendPayload } from "@/lib/scheduled-send.server";
import { runLeadFollowupJob, type LeadFollowupJobPayload } from "@/lib/lead-followup.server";
import {
  processContentGenerationJob,
  type ContentGenerationJobPayload,
} from "@/lib/content-generation-worker.server";
import {
  processRenderCompositionJob,
  type RenderCompositionJobPayload,
} from "@/lib/render-composition-worker.server";
import { RetryableJobError } from "@/lib/job-retry";
import { tryConsumeAiRate } from "@/lib/ai-rate.server";
import { runQrHistoryImport } from "@/lib/evolution-history.server";
import { hasNewerAiReplyJob } from "@/lib/ai-reply-burst.server";

initSentry("worker");

const POLL_INTERVAL_MS = 1500;
const BATCH_SIZE = 5;
const MAX_IN_FLIGHT_JOBS = 40; // digitando/envio; Gemini tem semáforo próprio (18)
const PER_WORKSPACE_LIMIT_PER_MINUTE = 25; // protege 1 cliente de estourar a cota de todos
const MAX_ATTEMPTS = 5;
const STALE_PROCESSING_MS = 5 * 60_000; // job travado em "processing" (worker caiu no meio) volta a pending
const DRAIN_TIMEOUT_MS = 90_000;

type JobType =
  | "ai_reply"
  | "csat_send"
  | "scheduled_send"
  | "content_generation"
  | "render_composition"
  | "booking_reminder"
  | "lead_followup"
  | "qr_history_import"
  | "billing_disconnect_zernio"
  | "support_ai_reply";

type JobRow = {
  id: string;
  workspace_owner_id: string;
  contact_id: string;
  instance_name: string;
  /** Para "ai_reply" é MessageJobPayload; para "csat_send" é { survey_id }. */
  payload: MessageJobPayload | Record<string, unknown>;
  attempts: number;
  job_type: JobType;
  scheduled_at: string;
};

// Limite por workspace: RPC try_consume_ai_rate (janela 60s no banco).
// Com N workers a cota não se multiplica. Throttle não é falha (devolve attempts).
let activeCount = 0;
let shuttingDown = false;

/**
 * Devolve um job throttlado para a fila.
 *
 * Duas coisas importam aqui, e as duas só ficaram possíveis com `scheduled_at`:
 *
 * 1. Adia 5s em vez de devolver para "agora". Antes o job voltava a `pending`
 *    e o poll de 1,5s reclamava na hora, girando em falso contra um workspace
 *    que estourou a cota.
 * 2. Devolve o `attempts`. O incremento acontece no claim (RPC), então um job
 *    só throttlado consumia tentativa sem nunca ter sido executado — bastavam
 *    5 voltas de throttle para virar dead-letter. Throttle não é falha.
 */
async function releaseBackToPending(
  jobId: string,
  attempts: number,
  delayMs = 5_000,
  lastError?: string,
) {
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({
      status: "pending",
      scheduled_at: new Date(Date.now() + delayMs).toISOString(),
      attempts: Math.max(0, attempts - 1),
      ...(lastError ? { last_error: lastError.slice(0, 500) } : {}),
    })
    .eq("id", jobId);
  if (error) console.error("[job-worker] release falhou:", jobId, error.message);
}

async function markDone(jobId: string) {
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({ status: "done" })
    .eq("id", jobId);
  if (error) console.error("[job-worker] markDone falhou:", jobId, error.message);
}

async function markError(jobId: string, attempts: number, message: string) {
  const status = attempts >= MAX_ATTEMPTS ? "error" : "pending";
  // Backoff exponencial: 2s, 4s, 8s, 16s, 32s. Antes o retry era imediato
  // (voltava a `pending` e o poll de 1,5s pegava de novo), então as 5
  // tentativas se esgotavam em ~8 segundos — um 500 transitório do Gemini
  // virava dead-letter sem nunca ter tido chance real de reprocessar.
  const backoffMs = Math.min(2 ** Math.max(1, attempts) * 1000, 60_000);
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({
      status,
      last_error: message.slice(0, 500),
      ...(status === "pending"
        ? { scheduled_at: new Date(Date.now() + backoffMs).toISOString() }
        : {}),
    })
    .eq("id", jobId);
  if (error) console.error("[job-worker] markError falhou:", jobId, error.message);
}

async function runJob(job: JobRow) {
  activeCount++;
  try {
    // O rate limit por workspace existe para proteger a cota do Gemini, então
    // só se aplica a jobs que chamam a IA. CSAT não toca LLM — passá-lo por
    // aqui o atrasaria sem motivo e, pior, um workspace com muito volume de IA
    // adiaria indefinidamente o envio das pesquisas.
    //
    // Contrapartida: envios de CSAT ficam invisíveis para qualquer throttle.
    // A defesa contra rajada (resolver 200 conversas de uma vez) é o jitter no
    // `scheduled_at`, aplicado pelo trigger que enfileira — não aqui.
    if (job.job_type === "ai_reply") {
      // Rajada: se o cliente mandou outra mensagem depois desta, o job dela
      // responde tudo de uma vez (vê esta no histórico). Pula sem gastar cota.
      if (await hasNewerAiReplyJob(job.id, job.contact_id)) {
        console.log("[job-worker] ai_reply pulado (mensagem mais nova na fila)", job.id);
        return;
      }
      const allowed = await tryConsumeAiRate(
        job.workspace_owner_id,
        PER_WORKSPACE_LIMIT_PER_MINUTE,
      );
      if (!allowed) {
        await releaseBackToPending(job.id, job.attempts);
        return;
      }
      await processMessageJob({
        workspaceOwnerId: job.workspace_owner_id,
        contactId: job.contact_id,
        instanceName: job.instance_name,
        payload: job.payload as MessageJobPayload,
      });
    } else if (job.job_type === "csat_send") {
      await sendCsatSurvey({
        surveyId: String((job.payload as any)?.survey_id ?? ""),
        scheduledAt: job.scheduled_at,
        attempts: job.attempts,
      });
    } else if (job.job_type === "booking_reminder") {
      await sendBookingReminder({
        appointmentId: String((job.payload as any)?.appointment_id ?? ""),
        scheduledAt: job.scheduled_at,
      });
    } else if (job.job_type === "lead_followup") {
      // Resgate de lead: usa Gemini (classificação + geração), então respeita o
      // rate limit por workspace como o ai_reply.
      const allowed = await tryConsumeAiRate(
        job.workspace_owner_id,
        PER_WORKSPACE_LIMIT_PER_MINUTE,
      );
      if (!allowed) {
        await releaseBackToPending(job.id, job.attempts);
        return;
      }
      await runLeadFollowupJob({
        workspaceOwnerId: job.workspace_owner_id,
        contactId: job.contact_id,
        payload: job.payload as LeadFollowupJobPayload,
      });
    } else if (job.job_type === "scheduled_send") {
      // Mensagem agendada pelo atendente. Não passa pelo rate limit da IA:
      // é ação humana explícita, pontual, e não bate no Gemini.
      await runScheduledSend({
        workspaceOwnerId: job.workspace_owner_id,
        contactId: job.contact_id,
        instanceName: job.instance_name,
        payload: job.payload as ScheduledSendPayload,
      });
    } else if (job.job_type === "content_generation") {
      // Geração de conteúdo por IA. Isolado do fluxo de mensageria: consome
      // Gemini pro texto mas em cota separada; conta contra o próprio rate
      // limit por workspace pra evitar rajadas.
      const allowed = await tryConsumeAiRate(
        job.workspace_owner_id,
        PER_WORKSPACE_LIMIT_PER_MINUTE,
      );
      if (!allowed) {
        await releaseBackToPending(job.id, job.attempts);
        return;
      }
      await processContentGenerationJob(job.payload as unknown as ContentGenerationJobPayload);
    } else if (job.job_type === "render_composition") {
      // Renderização final do PNG (foto base + camadas do editor).
      // Roda no Railway porque requer satori/resvg instalados nativamente.
      // Não conta rate limit da IA — é só CPU/render.
      await processRenderCompositionJob(
        job.payload as unknown as RenderCompositionJobPayload,
      );
    } else if (job.job_type === "qr_history_import") {
      await runQrHistoryImport({
        workspaceOwnerId: job.workspace_owner_id,
        instanceName: job.instance_name,
        attempts: job.attempts,
      });
    } else if (job.job_type === "billing_disconnect_zernio") {
      // Tolerância do atraso venceu. Relê o status atual: se o cliente pagou
      // nesse meio-tempo, não desconecta. Zernio cobra por dia conectado.
      const { data: prof } = await supabaseAdmin
        .from("profiles")
        .select("subscription_status")
        .eq("id", job.workspace_owner_id)
        .maybeSingle();
      const status = (prof as { subscription_status?: string | null } | null)
        ?.subscription_status;
      const { shouldDisconnectOnGraceRun } = await import("@/lib/billing-enforcement");
      if (shouldDisconnectOnGraceRun(status)) {
        const { disconnectAllZernioForWorkspace } = await import(
          "@/lib/zernio-account-sync.server"
        );
        await disconnectAllZernioForWorkspace(job.workspace_owner_id);
      }
    } else if (job.job_type === "support_ai_reply") {
      const allowed = await tryConsumeAiRate(
        job.workspace_owner_id,
        PER_WORKSPACE_LIMIT_PER_MINUTE,
      );
      if (!allowed) {
        await releaseBackToPending(job.id, job.attempts);
        return;
      }
      const ticketId =
        typeof (job.payload as { ticket_id?: unknown }).ticket_id === "string"
          ? (job.payload as { ticket_id: string }).ticket_id
          : "";
      if (!ticketId) throw new Error("support_ai_reply sem ticket_id");
      const { processSupportAiReplyJob } = await import("@/lib/support-agent.server");
      await processSupportAiReplyJob({
        workspaceOwnerId: job.workspace_owner_id,
        ticketId,
      });
    } else {
      // Tipo desconhecido: marca done em vez de ficar reprocessando para sempre.
      console.warn("[job-worker] job_type desconhecido, ignorando:", job.job_type, job.id);
    }
    await markDone(job.id);
  } catch (e: any) {
    console.error("[job-worker] job falhou:", job.id, e?.message ?? e);
    if (e instanceof RetryableJobError) {
      await releaseBackToPending(job.id, job.attempts, e.retryAfterMs, e.message);
      return;
    }
    captureException(e);
    await markError(job.id, job.attempts, String(e?.message ?? e));
  } finally {
    activeCount--;
  }
}

async function pollOnce() {
  if (shuttingDown) return;
  if (activeCount >= MAX_IN_FLIGHT_JOBS) return;
  const claimSize = Math.min(BATCH_SIZE, MAX_IN_FLIGHT_JOBS - activeCount);
  const { data: jobs, error } = await supabaseAdmin.rpc("claim_message_jobs", {
    p_batch_size: claimSize,
  });
  if (error) {
    console.error("[job-worker] claim falhou:", error.message);
    return;
  }
  if (!jobs || jobs.length === 0) return;
  console.log(`[job-worker] processando ${jobs.length} job(s)`);
  for (const job of jobs as JobRow[]) {
    void runJob(job); // dispara em paralelo, até o teto de concorrência
  }
}

async function reapStaleJobs() {
  const cutoff = new Date(Date.now() - STALE_PROCESSING_MS).toISOString();
  const { error } = await supabaseAdmin
    .from("message_jobs")
    .update({ status: "pending" })
    .eq("status", "processing")
    .lt("locked_at", cutoff);
  if (error) console.error("[job-worker] reap falhou:", error.message);
}

async function pollLoop() {
  for (;;) {
    try {
      await pollOnce();
    } catch (e: any) {
      console.error("[job-worker] erro no loop:", e?.message ?? e);
      captureException(e);
    }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
}

console.log("[job-worker] iniciado", {
  pollIntervalMs: POLL_INTERVAL_MS,
  batchSize: BATCH_SIZE,
  maxInFlightJobs: MAX_IN_FLIGHT_JOBS,
  perWorkspaceLimitPerMinute: PER_WORKSPACE_LIMIT_PER_MINUTE,
});

setInterval(() => {
  reapStaleJobs().catch((e) => console.error("[job-worker] reap erro:", e?.message ?? e));
}, 30_000);

function beginShutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(
    `[job-worker] ${signal} recebido, parando claim; esperando ${activeCount} job(s) até ${DRAIN_TIMEOUT_MS}ms`,
  );
  const started = Date.now();
  const timer = setInterval(() => {
    const elapsed = Date.now() - started;
    if (activeCount <= 0 || elapsed >= DRAIN_TIMEOUT_MS) {
      clearInterval(timer);
      console.log("[job-worker] encerrando", { activeCount, elapsedMs: elapsed });
      process.exit(0);
    }
  }, 200);
}

process.on("SIGTERM", () => beginShutdown("SIGTERM"));
process.on("SIGINT", () => beginShutdown("SIGINT"));

pollLoop();
