// Modo "coletar e passar para o atendente" (profiles.ai_handoff_mode = 'collect').
// Regras puras, sem I/O — testes em src/lib/__tests__/ai-handoff.test.ts.
//
// Para negócios em que a IA não fecha o serviço (ex.: tapeçaria, tudo é
// personalizado): a IA faz poucas perguntas, entrega um resumo à equipe e
// passa a conversa para "Aguardando humano". O teto de mensagens
// (ai_transfer_after_messages) garante que ela nunca fique perguntando em looping.

import { extractJsonBlocks } from "@/lib/appointment-json";

export const HANDOFF_MARKER = "HANDOFF_JSON:";

export type HandoffMode = "off" | "collect";

export function parseHandoffMode(raw: unknown): HandoffMode {
  return raw === "collect" ? "collect" : "off";
}

/** Teto efetivo de mensagens seguidas da IA antes de passar para a equipe. */
export function handoffMaxMessages(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 4;
  return Math.min(20, Math.max(2, Math.round(n)));
}

/**
 * Esta resposta é a última da IA antes de passar? `aiStreak` = mensagens da
 * IA já enviadas em sequência (sem um humano no meio) nas últimas 24h.
 */
export function isLastAiTurn(aiStreak: number, maxMessages: number): boolean {
  return aiStreak + 1 >= maxMessages;
}

/**
 * Quantas mensagens da IA seguidas, da mais recente para trás, até achar uma
 * mensagem de pessoa da equipe. `outbound` em ordem da mais nova para a mais
 * antiga, só mensagens que saíram para o cliente.
 */
export function countAiStreak(outbound: { is_ai: boolean | null }[]): number {
  let n = 0;
  for (const m of outbound) {
    if (m.is_ai) n++;
    else break;
  }
  return n;
}

export function buildHandoffLayer(args: { maxMessages: number; aiStreak: number }): string {
  const last = isLastAiTurn(args.aiStreak, args.maxMessages);
  const lines = [
    "=== MODO COLETA: VOCÊ ANOTA O PEDIDO E PASSA PARA A EQUIPE ===",
    "Neste negócio quem fecha orçamento, valor, prazo e horário é um atendente da equipe. Seu papel é entender o pedido, anotar o básico e passar a conversa.",
    "1. Faça no máximo uma pergunta por mensagem, curta e natural, como uma pessoa no balcão. Nada de listas ou formulários.",
    "2. Se o cliente não souber, não quiser responder ou mudar de assunto, NÃO insista: siga com o que tem.",
    "3. Não prometa valor, prazo, horário nem confirme que a loja faz algo que não esteja no catálogo.",
    `4. Quando já tiver o básico do pedido (ou o cliente pedir uma pessoa, ou perguntar algo que só a equipe responde), encerre como a mesma pessoa que está atendendo: diga que vai montar o orçamento (ou verificar, se não for orçamento) e peça para o cliente aguardar um instante. NÃO diga que vai passar para outra pessoa, para um atendente ou para a equipe, e NÃO diga que o serviço "é sob orçamento". No FINAL da resposta, numa linha própria, escreva ${HANDOFF_MARKER}{"summary":"<resumo para a equipe>"}`,
    "5. O resumo é para a equipe, não para o cliente: carro (modelo/ano), o que ele quer fazer, material/cor se disse, se mandou foto, e o que ainda falta perguntar. Máximo 400 caracteres.",
    `6. Você tem no máximo ${args.maxMessages} mensagens nesta conversa antes de passar. Já usou ${args.aiStreak}.`,
  ];
  if (last) {
    lines.push(
      `ESTA É A SUA ÚLTIMA MENSAGEM: agradeça, diga que vai montar o orçamento (ou verificar) e peça para aguardar um instante, sem dizer que outra pessoa assume, e termine OBRIGATORIAMENTE com ${HANDOFF_MARKER}{"summary":"..."}.`,
    );
  }
  return lines.join("\n");
}

export type HandoffParse = { found: boolean; summary: string; cleanedText: string };

/** Lê o marcador HANDOFF_JSON. O cliente nunca vê o bloco. */
export function parseHandoff(text: string): HandoffParse {
  const ex = extractJsonBlocks(text, HANDOFF_MARKER);
  if (!ex) return { found: false, summary: "", cleanedText: text };
  const first = ex.payloads[0] as { summary?: unknown } | undefined;
  const summary = typeof first?.summary === "string" ? first.summary.trim().slice(0, 600) : "";
  return { found: true, summary, cleanedText: ex.cleanedText };
}

/** Nota interna gravada na conversa quando a IA passa para a equipe. */
export function handoffNoteText(summary: string, forcedByLimit: boolean): string {
  const head = forcedByLimit
    ? "Resumo da IA (limite de mensagens atingido):"
    : "Resumo da IA para o atendimento:";
  return `${head}\n${summary || "A IA não deixou resumo. Leia as últimas mensagens."}`;
}
