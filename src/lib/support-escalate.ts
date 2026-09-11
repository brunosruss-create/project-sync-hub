/**
 * Regras de handoff IA → humano. Puro: sem I/O.
 * Qualquer critério verdadeiro escala.
 */
import type {
  SupportTicketAuthorType,
  SupportTicketCategory,
  SupportTicketPriority,
} from "@/lib/support-ticket-transitions";

export const CONFIDENCE_THRESHOLD = 0.6;
/** Escala no 4º turno do usuário (mais de 3 mensagens `usuario`). */
export const MAX_IA_TURNS_BEFORE_ESCALATE = 3;

export type SupportSentimento = "positivo" | "neutro" | "negativo";

export type DeveEscalarInput = {
  lastUserText: string;
  deveEscalarSugestao: boolean;
  confianca: number;
  userTurnCount: number;
  category: SupportTicketCategory;
  priority: SupportTicketPriority;
  bugCritico: boolean;
  sentimento: SupportSentimento;
};

const HUMAN_RE =
  /\b(atendente|humano|pessoa real|falar com alguem|quero (um )?humano|suporte humano|pessoa de verdade)\b/;

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function pedeHumano(text: string): boolean {
  if (!text.trim()) return false;
  return HUMAN_RE.test(fold(text));
}

export function countUserTurns(
  messages: ReadonlyArray<{ author_type: SupportTicketAuthorType | string }>,
): number {
  return messages.filter((m) => m.author_type === "usuario").length;
}

export function deveEscalar(input: DeveEscalarInput): boolean {
  if (input.deveEscalarSugestao) return true;
  if (pedeHumano(input.lastUserText)) return true;
  if (input.confianca < CONFIDENCE_THRESHOLD) return true;
  if (input.userTurnCount > MAX_IA_TURNS_BEFORE_ESCALATE) return true;
  if (input.category === "bug" && (input.bugCritico || input.priority === "urgente")) return true;
  if (input.sentimento === "negativo") return true;
  return false;
}

export type DeveEscalarAposRagInput = DeveEscalarInput & { ragHitCount: number };

/**
 * Com trecho na KB e confiança alta, ignora só a sugestão da IA (FAQ de plano/uso).
 * Pedido de humano, confiança baixa, turnos, bug grave e sentimento negativo seguem.
 */
export function deveEscalarAposRag(input: DeveEscalarAposRagInput): boolean {
  const faqComBase =
    input.ragHitCount > 0 &&
    input.confianca >= CONFIDENCE_THRESHOLD &&
    !pedeHumano(input.lastUserText) &&
    input.sentimento !== "negativo" &&
    !(input.category === "bug" && (input.bugCritico || input.priority === "urgente")) &&
    input.userTurnCount <= MAX_IA_TURNS_BEFORE_ESCALATE;
  if (faqComBase) return false;
  return deveEscalar(input);
}
