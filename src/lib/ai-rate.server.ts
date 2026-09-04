import { supabaseAdmin } from "@/integrations/supabase/client.server";

const DEFAULT_LIMIT = 25;

/**
 * Consome 1 unidade da cota de IA do workspace (janela 60s no banco).
 * true = pode chamar a IA. RPC fora do ar: fail open (não derruba atendimento).
 */
export async function tryConsumeAiRate(
  workspaceOwnerId: string,
  limit: number = DEFAULT_LIMIT,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("try_consume_ai_rate", {
    p_owner: workspaceOwnerId,
    p_limit: limit,
  });
  if (error) {
    console.error("[ai-rate] try_consume_ai_rate falhou, fail open:", error.message);
    return true;
  }
  return data === true;
}
