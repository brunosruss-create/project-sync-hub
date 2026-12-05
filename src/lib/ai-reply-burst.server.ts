// Rajada de mensagens do cliente ("tem foto?", "Tem foro?", "Foto") virava
// uma resposta da IA por mensagem — duas ou três respostas repetidas. Agora:
//   1. o webhook enfileira o job da IA com um pequeno atraso (AI_REPLY_DEBOUNCE_MS);
//   2. o worker, antes de rodar, pula o job se já existe um job MAIS NOVO do
//      mesmo contato esperando. Só a última mensagem da rajada é respondida,
//      e ela enxerga as anteriores no histórico da conversa.
//
// Escrita no servidor (webhook/worker, service role). Nunca importar no cliente.

import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Espera antes de responder, para juntar mensagens mandadas em sequência. */
export const AI_REPLY_DEBOUNCE_MS = 5_000;

/** `scheduled_at` para um job de resposta da IA recém-enfileirado. */
export function debouncedScheduledAt(now: number = Date.now()): string {
  return new Date(now + AI_REPLY_DEBOUNCE_MS).toISOString();
}

/**
 * True se o contato tem outro job de resposta da IA criado DEPOIS deste e
 * ainda não concluído — então este pode ser pulado. Em erro devolve false
 * (melhor responder em dobro do que não responder).
 */
export async function hasNewerAiReplyJob(jobId: string, contactId: string): Promise<boolean> {
  try {
    const { data: me } = await supabaseAdmin
      .from("message_jobs")
      .select("created_at")
      .eq("id", jobId)
      .maybeSingle();
    const createdAt = (me as { created_at?: string } | null)?.created_at;
    if (!createdAt) return false;
    const { data: newer, error } = await supabaseAdmin
      .from("message_jobs")
      .select("id")
      .eq("contact_id", contactId)
      .eq("job_type", "ai_reply")
      .in("status", ["pending", "processing"])
      .gt("created_at", createdAt)
      .neq("id", jobId)
      .limit(1);
    if (error) return false;
    return (newer ?? []).length > 0;
  } catch (e) {
    console.warn("[ai-burst] checagem falhou:", (e as Error)?.message ?? e);
    return false;
  }
}
