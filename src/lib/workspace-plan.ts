import type { WorkspaceCapabilities } from "@/lib/workspace-capabilities";

export const PRODUCT_PLAN_IDS = ["comecar", "recepcao", "operacao"] as const;
export type ProductPlanId = (typeof PRODUCT_PLAN_IDS)[number];

export const PRODUCT_PLAN_LABELS: Record<ProductPlanId, string> = {
  comecar: "Começar",
  recepcao: "Recepção",
  operacao: "Operação",
};

export const CONVERSATION_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

export type PlanLimits = {
  maxSeats: number;
  maxConversationsMonth: number;
};

export type PlanDefinition = PlanLimits & {
  id: ProductPlanId;
  capabilities: WorkspaceCapabilities;
};

const COMECAR_CAPS: WorkspaceCapabilities = {
  chat_whatsapp_qr: true,
  chat_whatsapp_cloud: true,
  chat_instagram: false,
  chat_messenger: false,
  publish_social: false,
  comment_to_dm: false,
  departments: false,
  rotation: false,
  meta_templates: false,
};

const RECEPCAO_CAPS: WorkspaceCapabilities = {
  ...COMECAR_CAPS,
  chat_whatsapp_qr: false,
  chat_instagram: true,
  chat_messenger: true,
  departments: true,
  rotation: true,
  meta_templates: true,
};

const OPERACAO_CAPS: WorkspaceCapabilities = {
  ...RECEPCAO_CAPS,
  publish_social: true,
  comment_to_dm: true,
};

export const PLAN_DEFINITIONS: Record<ProductPlanId, PlanDefinition> = {
  comecar: {
    id: "comecar",
    capabilities: COMECAR_CAPS,
    maxSeats: 2,
    maxConversationsMonth: 1500,
  },
  recepcao: {
    id: "recepcao",
    capabilities: RECEPCAO_CAPS,
    maxSeats: 5,
    maxConversationsMonth: 5000,
  },
  operacao: {
    id: "operacao",
    capabilities: OPERACAO_CAPS,
    maxSeats: 10,
    maxConversationsMonth: 10000,
  },
};

/** Plano ausente ou legado (trial/starter/pro/enterprise) vira Começar. */
export function normalizeProductPlan(raw: unknown): ProductPlanId {
  if (raw === "recepcao") return "recepcao";
  if (raw === "operacao") return "operacao";
  return "comecar";
}

export function capabilitiesForPlan(plan: ProductPlanId): WorkspaceCapabilities {
  return PLAN_DEFINITIONS[plan].capabilities;
}

export function limitsForPlan(plan: ProductPlanId): PlanLimits {
  const def = PLAN_DEFINITIONS[plan];
  return { maxSeats: def.maxSeats, maxConversationsMonth: def.maxConversationsMonth };
}

export function startOfMonthSaoPaulo(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  return new Date(Date.UTC(year, month - 1, 1, 3, 0, 0));
}

export type ConversationQuotaState = {
  used: number;
  limit: number;
  exceededAt: string | null;
  graceEndsAt: string | null;
  inGrace: boolean;
  aiBlocked: boolean;
};
