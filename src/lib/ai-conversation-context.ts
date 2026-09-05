/**
 * Contexto que a secretária manda à Gemini.
 * Vendemos conversa, não token: o histórico ao vivo é curto; o resto vai
 * no resumo. Não mistura com a janela/cobrança da Meta.
 */

export const AI_LIVE_HISTORY_MAX = 20;
export const AI_LIVE_MESSAGE_CHARS = 500;
/** Resumo entra logo após o teto ao vivo, para o meio do fio não sumir. */
export const AI_SUMMARY_THRESHOLD = 24;

export type LiveHistoryRow = {
  direction?: string | null;
  content?: string | null;
  message_type?: string | null;
};

export type LiveHistoryTurn = { role: "user" | "assistant"; content: string };

function turnFromRow(h: LiveHistoryRow): LiveHistoryTurn | null {
  const role = h.direction === "inbound" ? ("user" as const) : ("assistant" as const);
  let content = String(h.content ?? "").trim();
  if (h.message_type === "image") {
    const legenda = content ? ` (legenda: "${content}")` : "";
    content =
      role === "assistant"
        ? `[Você já enviou uma foto do serviço para o cliente nesta conversa${legenda}. Não diga que não tem fotos.]`
        : `[O cliente enviou uma foto${legenda}]`;
  }
  if (!content.length) return null;
  return { role, content: content.slice(0, AI_LIVE_MESSAGE_CHARS) };
}

/**
 * `rows` vêm da mais antiga para a mais nova. A última é a mensagem atual
 * (já vai como `message`) e sai da lista.
 */
export function rowsToLiveHistory(rows: LiveHistoryRow[]): LiveHistoryTurn[] {
  const turns = rows.map(turnFromRow).filter((m): m is LiveHistoryTurn => m != null);
  if (turns.length > 0) turns.pop();
  if (turns.length <= AI_LIVE_HISTORY_MAX) return turns;
  return turns.slice(-AI_LIVE_HISTORY_MAX);
}
