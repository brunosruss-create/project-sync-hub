import type { AiEvalFixture } from "@/lib/ai-respond.server";

export const EVAL_IDS = {
  workspace: "00000000-0000-4000-8000-000000000001",
  jaq: "11111111-1111-4111-8111-111111111111",
  bruno: "22222222-2222-4222-8222-222222222222",
  service: "33333333-3333-4333-8333-333333333333",
};

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

function hours(days: Partial<Record<(typeof DAYS)[number], { start: string; end: string }>>) {
  const out: Record<string, { enabled: boolean; active: boolean; start?: string; end?: string }> = {};
  for (const d of DAYS) {
    const cfg = days[d];
    if (cfg) out[d] = { enabled: true, active: true, start: cfg.start, end: cfg.end };
    else out[d] = { enabled: false, active: false };
  }
  return out;
}

/** IA responde 24h no eval — o que testamos é a jornada do profissional, não o gate. */
const AI_ALWAYS_OPEN = hours({
  monday: { start: "00:00", end: "23:59" },
  tuesday: { start: "00:00", end: "23:59" },
  wednesday: { start: "00:00", end: "23:59" },
  thursday: { start: "00:00", end: "23:59" },
  friday: { start: "00:00", end: "23:59" },
  saturday: { start: "00:00", end: "23:59" },
  sunday: { start: "00:00", end: "23:59" },
});

/** Negócio abre terça — a armadilha da captura. Jaqueline não. */
const BUSINESS_HOURS = hours({
  monday: { start: "08:00", end: "18:00" },
  tuesday: { start: "08:00", end: "18:00" },
  wednesday: { start: "08:00", end: "18:00" },
  thursday: { start: "08:00", end: "18:00" },
  friday: { start: "08:00", end: "18:00" },
  saturday: { start: "08:00", end: "12:00" },
});

const JAQ_HOURS = hours({
  monday: { start: "09:00", end: "18:00" },
  wednesday: { start: "09:00", end: "18:00" },
  thursday: { start: "09:00", end: "18:00" },
  friday: { start: "09:00", end: "18:00" },
});

const BRUNO_HOURS = hours({
  tuesday: { start: "09:00", end: "18:00" },
  thursday: { start: "09:00", end: "18:00" },
  saturday: { start: "09:00", end: "12:00" },
});

export type SegmentRow = {
  id: string;
  name: string;
  segment_prompt: string | null;
  default_transfer_keywords: string[] | null;
  default_required_fields: string[] | null;
};

export function twoProsFixture(segment: SegmentRow, serviceName: string): AiEvalFixture {
  return {
    profile: {
      id: EVAL_IDS.workspace,
      ai_enabled: true,
      ai_schedule_enabled: true,
      ai_can_reschedule: true,
      ai_can_cancel: true,
      ai_assistant_name: "Sofia",
      ai_introduce_by_name: true,
      ai_declare_as_ai: false,
      ai_mention_business_name: true,
      ai_tone: "amigavel",
      ai_timezone: "America/Sao_Paulo",
      business_timezone: "America/Sao_Paulo",
      business_name: segment.name === "Outro / Personalizado" ? "Casa Eval" : segment.name,
      business_description: `Negócio do segmento ${segment.name}. Só ofereça o que estiver no catálogo.`,
      business_hours: BUSINESS_HOURS,
      ai_working_hours: AI_ALWAYS_OPEN,
      ai_out_of_hours_enabled: false,
      ai_max_questions_per_message: 1,
      ai_min_advance_hours: 2,
      ai_has_multiple_professionals: true,
      ai_can_share_contact_info: true,
      ai_required_fields: [],
      ai_custom_questions: [],
      ai_transfer_keywords: ["atendente", "humano"],
      msg_transfer_enabled: true,
    },
    segment: {
      id: segment.id,
      segment_prompt: segment.segment_prompt,
      default_transfer_keywords: segment.default_transfer_keywords,
      default_required_fields: segment.default_required_fields,
    },
    services: [
      {
        id: EVAL_IDS.service,
        name: serviceName,
        description: serviceName,
        duration_minutes: 30,
        price_cents: 15000,
        price_disclosure_policy: "always",
        photos: [],
        photo_send_policy: "never",
        kind: "consultation",
      },
    ],
    professionals: [
      {
        id: EVAL_IDS.jaq,
        name: "Dra. Jaqueline",
        role: "profissional",
        working_hours: JAQ_HOURS,
      },
      {
        id: EVAL_IDS.bruno,
        name: "Dr. Bruno",
        role: "profissional",
        working_hours: BRUNO_HOURS,
      },
    ],
    upcoming: [],
    contactAppointments: [],
  };
}

export function serviceNameForSegment(name: string): string {
  if (/barbearia/i.test(name)) return "Corte";
  if (/sal[aã]o/i.test(name)) return "Corte feminino";
  if (/estética/i.test(name)) return "Avaliação";
  if (/odontolog/i.test(name)) return "Consulta";
  if (/oficina/i.test(name)) return "Inspeção";
  if (/lava/i.test(name)) return "Lavagem simples";
  if (/assistência/i.test(name)) return "Diagnóstico";
  if (/academia|pilates/i.test(name)) return "Aula experimental";
  if (/veterin/i.test(name)) return "Consulta";
  if (/nutri/i.test(name)) return "Consulta";
  if (/psicolog/i.test(name)) return "Sessão";
  if (/advocac|jurídico/i.test(name)) return "Consulta inicial";
  if (/laborat/i.test(name)) return "Coleta";
  if (/fisioterap/i.test(name)) return "Avaliação";
  return "Consulta";
}
