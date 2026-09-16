import type { MessageKey } from "@/i18n";

export const ONBOARDING_STEP_STORAGE_KEY = "zf:onboarding-step";
export const ONBOARDING_OAUTH_RETURN_KEY = "zf:onboarding-oauth";

export const ONBOARDING_STEP_IDS = [
  "welcome",
  "identity",
  "business_hours",
  "contact",
  "whatsapp",
  "whatsapp_avisos",
  "instagram",
  "messenger",
  "ai_personality",
  "ai_hours",
  "ai_transfer",
  "services",
  "scheduling",
  "ai_followup",
  "team",
  "tour",
  "finish",
] as const;

export type OnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export type OnboardingStepDef = {
  id: OnboardingStepId;
  labelKey: MessageKey;
  whatKey: MessageKey;
  whyKey: MessageKey;
  howKey: MessageKey;
  optional: boolean;
};

export const ONBOARDING_STEPS: OnboardingStepDef[] = [
  {
    id: "welcome",
    labelKey: "onboarding.welcome",
    optional: false,
    whatKey: "onboarding.copy.welcomeWhat",
    whyKey: "onboarding.copy.welcomeWhy",
    howKey: "onboarding.copy.welcomeHow",
  },
  {
    id: "identity",
    labelKey: "onboarding.identity",
    optional: false,
    whatKey: "onboarding.copy.identityWhat",
    whyKey: "onboarding.copy.identityWhy",
    howKey: "onboarding.copy.identityHow",
  },
  {
    id: "business_hours",
    labelKey: "onboarding.businessHours",
    optional: false,
    whatKey: "onboarding.copy.businessHoursWhat",
    whyKey: "onboarding.copy.businessHoursWhy",
    howKey: "onboarding.copy.businessHoursHow",
  },
  {
    id: "contact",
    labelKey: "onboarding.contact",
    optional: true,
    whatKey: "onboarding.copy.contactWhat",
    whyKey: "onboarding.copy.contactWhy",
    howKey: "onboarding.copy.contactHow",
  },
  {
    id: "whatsapp",
    labelKey: "onboarding.whatsapp",
    optional: false,
    whatKey: "onboarding.copy.whatsappWhat",
    whyKey: "onboarding.copy.whatsappWhy",
    howKey: "onboarding.copy.whatsappHow",
  },
  {
    id: "whatsapp_avisos",
    labelKey: "onboarding.whatsappAvisos",
    optional: true,
    whatKey: "onboarding.copy.whatsappAvisosWhat",
    whyKey: "onboarding.copy.whatsappAvisosWhy",
    howKey: "onboarding.copy.whatsappAvisosHow",
  },
  {
    id: "instagram",
    labelKey: "onboarding.instagram",
    optional: true,
    whatKey: "onboarding.copy.instagramWhat",
    whyKey: "onboarding.copy.instagramWhy",
    howKey: "onboarding.copy.instagramHow",
  },
  {
    id: "messenger",
    labelKey: "onboarding.messenger",
    optional: true,
    whatKey: "onboarding.copy.messengerWhat",
    whyKey: "onboarding.copy.messengerWhy",
    howKey: "onboarding.copy.messengerHow",
  },
  {
    id: "ai_personality",
    labelKey: "onboarding.aiPersonality",
    optional: false,
    whatKey: "onboarding.copy.aiPersonalityWhat",
    whyKey: "onboarding.copy.aiPersonalityWhy",
    howKey: "onboarding.copy.aiPersonalityHow",
  },
  {
    id: "ai_hours",
    labelKey: "onboarding.aiHours",
    optional: false,
    whatKey: "onboarding.copy.aiHoursWhat",
    whyKey: "onboarding.copy.aiHoursWhy",
    howKey: "onboarding.copy.aiHoursHow",
  },
  {
    id: "ai_transfer",
    labelKey: "onboarding.aiTransfer",
    optional: false,
    whatKey: "onboarding.copy.aiTransferWhat",
    whyKey: "onboarding.copy.aiTransferWhy",
    howKey: "onboarding.copy.aiTransferHow",
  },
  {
    id: "services",
    labelKey: "onboarding.services",
    optional: true,
    whatKey: "onboarding.copy.servicesWhat",
    whyKey: "onboarding.copy.servicesWhy",
    howKey: "onboarding.copy.servicesHow",
  },
  {
    id: "scheduling",
    labelKey: "onboarding.scheduling",
    optional: true,
    whatKey: "onboarding.copy.schedulingWhat",
    whyKey: "onboarding.copy.schedulingWhy",
    howKey: "onboarding.copy.schedulingHow",
  },
  {
    id: "ai_followup",
    labelKey: "onboarding.aiFollowup",
    optional: true,
    whatKey: "onboarding.copy.aiFollowupWhat",
    whyKey: "onboarding.copy.aiFollowupWhy",
    howKey: "onboarding.copy.aiFollowupHow",
  },
  {
    id: "team",
    labelKey: "onboarding.team",
    optional: true,
    whatKey: "onboarding.copy.teamWhat",
    whyKey: "onboarding.copy.teamWhy",
    howKey: "onboarding.copy.teamHow",
  },
  {
    id: "tour",
    labelKey: "onboarding.tour",
    optional: true,
    whatKey: "onboarding.copy.tourWhat",
    whyKey: "onboarding.copy.tourWhy",
    howKey: "onboarding.copy.tourHow",
  },
  {
    id: "finish",
    labelKey: "onboarding.finish",
    optional: false,
    whatKey: "onboarding.copy.finishWhat",
    whyKey: "onboarding.copy.finishWhy",
    howKey: "onboarding.copy.finishHow",
  },
];

export function stepIndex(id: OnboardingStepId): number {
  return ONBOARDING_STEP_IDS.indexOf(id);
}

export function clampStepIndex(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(Math.max(Math.trunc(n), 0), ONBOARDING_STEP_IDS.length - 1);
}

export function readStoredStepIndex(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(ONBOARDING_STEP_STORAGE_KEY);
    if (raw == null) return 0;
    if ((ONBOARDING_STEP_IDS as readonly string[]).includes(raw)) {
      return stepIndex(raw as OnboardingStepId);
    }
    return clampStepIndex(Number(raw));
  } catch {
    return 0;
  }
}

export function writeStoredStepIndex(index: number) {
  if (typeof window === "undefined") return;
  try {
    const i = clampStepIndex(index);
    window.localStorage.setItem(ONBOARDING_STEP_STORAGE_KEY, ONBOARDING_STEP_IDS[i]);
  } catch {
    /* ignore quota / private mode */
  }
}

export function onboardingStepAfterOAuth(
  platform: string,
): OnboardingStepId | null {
  if (platform === "whatsapp") return "whatsapp_avisos";
  if (platform === "instagram") return "instagram";
  if (platform === "facebook") return "messenger";
  return null;
}

export function markOnboardingOAuthReturn() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ONBOARDING_OAUTH_RETURN_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function consumeOnboardingOAuthReturn(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const hit = window.sessionStorage.getItem(ONBOARDING_OAUTH_RETURN_KEY) === "1";
    if (hit) window.sessionStorage.removeItem(ONBOARDING_OAUTH_RETURN_KEY);
    return hit;
  } catch {
    return false;
  }
}

export type OnboardingStepContext = {
  officialWhatsAppConnected: boolean;
  /** Recepção e Operação: Direct e Messenger no inbox. */
  inboxSocial: boolean;
};

export function stepVisible(id: OnboardingStepId, ctx: OnboardingStepContext): boolean {
  if (id === "whatsapp_avisos") return ctx.officialWhatsAppConnected;
  if (id === "instagram" || id === "messenger") return ctx.inboxSocial;
  return true;
}

/** Sem WhatsApp ligado, o guia não avança além deste passo (salvo revisão). */
export function clampOnboardingToWhatsApp(input: {
  step: number;
  reviewMode: boolean;
  whatsappConnected: boolean;
}): number {
  if (input.reviewMode || input.whatsappConnected) return input.step;
  const wa = stepIndex("whatsapp");
  return input.step > wa ? wa : input.step;
}

export function adjacentStepIndex(
  from: number,
  dir: 1 | -1,
  ctx: OnboardingStepContext,
): number {
  let i = from + dir;
  while (i >= 0 && i < ONBOARDING_STEP_IDS.length) {
    if (stepVisible(ONBOARDING_STEP_IDS[i], ctx)) return i;
    i += dir;
  }
  return from;
}
