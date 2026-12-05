// Regras puras (sem I/O) do resgate de lead. Separado de lead-followup.server.ts
// para ser testável sem puxar Supabase/Gemini — mesmo padrão de kanban-policy.ts
// e booking-reminder-slots.ts.

import { normalizeHours, parseHM, DAY_ORDER, type RawHours } from "@/lib/working-hours";

// ── Defaults (espelham a migration 20260907190000_lead_followup.sql) ──
export const DEFAULT_MAX_ATTEMPTS = 3;
export const DEFAULT_GHOST_HOURS = 4;
export const DEFAULT_NO_SHOW_HOURS = 4;
export const DEFAULT_INTERVALS_HOURS = [24, 72, 168, 336];
// Anti-spam: o pedido de parar precisa valer em qualquer idioma que a gente
// vende. Só português deixaria o cliente de fora sem saída a não ser bloquear.
export const DEFAULT_OPTOUT = [
  // pt
  "pare",
  "para de",
  "parar",
  "nao quero",
  "não quero",
  "descadastrar",
  "sair",
  "me deixe",
  "não perturbe",
  "nao perturbe",
  // en
  "stop",
  "unsubscribe",
  "do not contact",
  "don't contact",
  "leave me alone",
  "remove me",
  // es
  "no quiero",
  "dame de baja",
  "darme de baja",
  "no me contacten",
  "déjame en paz",
  "dejame en paz",
];

export type FollowupTrigger = "ghosted" | "no_show" | "abandoned_booking";

export type FollowupConfig = {
  enabled: boolean;
  maxAttempts: number;
  ghostHours: number;
  noShowHours: number;
  onGhost: boolean;
  onNoShow: boolean;
  respectAiHours: boolean;
  intervalsHours: number[];
  optoutKeywords: string[];
};

export const DISABLED_CONFIG: FollowupConfig = {
  enabled: false,
  maxAttempts: DEFAULT_MAX_ATTEMPTS,
  ghostHours: DEFAULT_GHOST_HOURS,
  noShowHours: DEFAULT_NO_SHOW_HOURS,
  onGhost: true,
  onNoShow: true,
  respectAiHours: true,
  intervalsHours: DEFAULT_INTERVALS_HOURS,
  optoutKeywords: DEFAULT_OPTOUT,
};

export function clampInt(n: unknown, min: number, max: number, fallback: number): number {
  const v = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function toHoursArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return DEFAULT_INTERVALS_HOURS;
  const arr = raw
    .map((x) => Number(x))
    .filter((x) => Number.isFinite(x) && x > 0)
    .map((x) => Math.min(336, Math.round(x)));
  return arr.length > 0 ? arr : DEFAULT_INTERVALS_HOURS;
}

/** True quando o texto do cliente pede para não ser mais contatado. */
export function isOptOut(text: string | null | undefined, keywords: string[]): boolean {
  const t = (text ?? "").toLowerCase();
  if (!t.trim()) return false;
  return keywords.some((kw) => kw && t.includes(kw.toLowerCase()));
}

/**
 * Horas de espera até a PRÓXIMA tentativa (número attemptsMade+1).
 * A 1ª tentativa usa `firstDelayHours`; da 2ª em diante usa os intervalos
 * configurados (tentativa 2 = intervals[0], tentativa 3 = intervals[1], ...).
 */
export function delayHoursForAttempt(
  config: FollowupConfig,
  attemptsMade: number,
  firstDelayHours: number,
): number {
  if (attemptsMade <= 0) return Math.max(0, firstDelayHours);
  const idx = attemptsMade - 1;
  const arr = config.intervalsHours;
  return arr[idx] ?? arr[arr.length - 1] ?? 24;
}

/** Instrução de tom que escala com a tentativa (leve → valor → última chamada). */
export function toneLine(attemptNumber: number, maxAttempts: number): string {
  if (attemptNumber >= maxAttempts && maxAttempts > 1) {
    return "Esta é a última tentativa: seja gentil, sem pressão, deixando claro que você encerra o assunto por aqui mas fica à disposição quando ele quiser voltar.";
  }
  if (attemptNumber === 1) {
    return "Tom leve e natural, só puxando o assunto de volta de onde parou.";
  }
  return "Reforce o valor do serviço ou traga um motivo concreto para retomar agora (sem inventar promoção que não existe).";
}

/** Minuto do dia + dia da semana no fuso do workspace. */
function zonedDayMinutes(date: Date, tz: string): { day: string; minutes: number } {
  try {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hour12: false,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const parts = Object.fromEntries(
      dtf
        .formatToParts(date)
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, p.value]),
    );
    const wd: Record<string, string> = {
      Sun: "sun",
      Mon: "mon",
      Tue: "tue",
      Wed: "wed",
      Thu: "thu",
      Fri: "fri",
      Sat: "sat",
    };
    const day = wd[parts.weekday as string] ?? "mon";
    const hour = parts.hour === "24" ? 0 : Number(parts.hour);
    return { day, minutes: hour * 60 + Number(parts.minute) };
  } catch {
    return {
      day: DAY_ORDER[(date.getDay() + 6) % 7],
      minutes: date.getHours() * 60 + date.getMinutes(),
    };
  }
}

/**
 * Empurra `from` para o próximo instante dentro do horário de atendimento da IA.
 * Sem horário configurado (ou respect desligado) devolve `from` inalterado.
 * Passo de 30 min, teto de 8 dias — nunca dispara mensagem de madrugada.
 */
export function nextAllowedSendTime(
  rawHours: RawHours,
  tz: string,
  from: Date,
  respect: boolean,
): Date {
  if (!respect) return from;
  const hours = normalizeHours(rawHours);
  if (!hours) return from;
  const STEP_MS = 30 * 60_000;
  const MAX_STEPS = 8 * 24 * 2; // 8 dias
  let candidate = from;
  for (let i = 0; i < MAX_STEPS; i++) {
    const { day, minutes } = zonedDayMinutes(candidate, tz);
    const cfg = hours[day];
    if (cfg?.active && cfg.ranges.length > 0) {
      for (const r of cfg.ranges) {
        const rs = parseHM(r.start);
        const re = parseHM(r.end);
        if (rs !== null && re !== null && minutes >= rs && minutes < re) return candidate;
      }
    }
    candidate = new Date(candidate.getTime() + STEP_MS);
  }
  return from; // não achou janela em 8 dias: envia assim mesmo em vez de nunca
}

// ── Estado do contato: quando NÃO perseguir ─────────────────

/** Status de agendamento que ainda vai acontecer (ou está acontecendo). */
export const ACTIVE_APPOINTMENT_STATUSES = ["scheduled", "confirmed", "in_progress"] as const;

export type ContactAppointment = {
  starts_at: string;
  ends_at?: string | null;
  status: string;
};

export type ContactFollowupState = {
  assignedAgentId: string | null;
  kanbanColumn: string | null;
  appointments: ContactAppointment[];
};

export type FollowupBlockReason = "upcoming_appointment" | "human_queue";

/**
 * Como o follow-up acontece para este contato:
 *  - auto: a IA manda sozinha (conversa só com a IA);
 *  - assisted: conversa tem atendente responsável — a IA só SUGERE e o
 *    atendente envia (ou descarta);
 *  - blocked: não tem follow-up agora.
 */
export type FollowupDecision =
  | { kind: "auto" }
  | { kind: "assisted" }
  | { kind: "blocked"; reason: FollowupBlockReason };

/** True se o contato tem agendamento ativo que ainda não terminou. */
export function hasUpcomingAppointment(
  appts: ContactAppointment[],
  now: Date = new Date(),
): boolean {
  const nowMs = now.getTime();
  return appts.some((a) => {
    if (!(ACTIVE_APPOINTMENT_STATUSES as readonly string[]).includes(a.status)) return false;
    const end = Date.parse(a.ends_at ?? a.starts_at);
    return Number.isFinite(end) && end >= nowMs;
  });
}

/**
 * Decide o modo do follow-up. Ordem importa:
 *  1. agendamento ativo futuro/em andamento → bloqueado (o lembrete cuida;
 *     nada de "quer agendar?" para quem já está agendado);
 *  2. aguardando humano (a IA transferiu e ninguém respondeu ainda) →
 *     bloqueado: a conversa já está na fila pedindo atenção;
 *  3. atendente responsável → assistido (IA sugere, atendente envia);
 *  4. senão → automático.
 */
export function followupDecision(
  state: ContactFollowupState,
  now: Date = new Date(),
): FollowupDecision {
  if (hasUpcomingAppointment(state.appointments, now)) {
    return { kind: "blocked", reason: "upcoming_appointment" };
  }
  if (state.kanbanColumn === "waiting_human") return { kind: "blocked", reason: "human_queue" };
  if (state.assignedAgentId) return { kind: "assisted" };
  return { kind: "auto" };
}

/**
 * Janela de envio do follow-up: o horário de FUNCIONAMENTO do negócio, não o
 * da IA. A IA pode responder 24h (o cliente puxou conversa), mas mensagem
 * proativa só sai em horário comercial. Sem horário do negócio, usa o da IA.
 */
export function followupSendHours(businessHours: RawHours, aiHours: RawHours): RawHours {
  return normalizeHours(businessHours) ? businessHours : aiHours;
}
