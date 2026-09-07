import { describe, expect, it } from "vitest";
import {
  adjacentStepIndex,
  clampOnboardingToWhatsApp,
  ONBOARDING_STEPS,
  onboardingStepAfterOAuth,
  stepIndex,
  stepVisible,
  type OnboardingStepContext,
} from "@/features/onboarding/onboarding-steps";
import { capabilitiesForPlan, type ProductPlanId } from "@/lib/workspace-plan";

function ctx(partial: Partial<OnboardingStepContext> = {}): OnboardingStepContext {
  return { officialWhatsAppConnected: false, inboxSocial: false, ...partial };
}

function ctxFromPlan(plan: ProductPlanId, officialWhatsAppConnected = false): OnboardingStepContext {
  return {
    officialWhatsAppConnected,
    inboxSocial: capabilitiesForPlan(plan).chat_instagram,
  };
}

describe("passo whatsapp", () => {
  it("é obrigatório", () => {
    const step = ONBOARDING_STEPS.find((s) => s.id === "whatsapp");
    expect(step?.optional).toBe(false);
  });

  it("puxa de volta se o passo salvo pulou o WhatsApp sem conexão", () => {
    expect(
      clampOnboardingToWhatsApp({
        step: stepIndex("team"),
        reviewMode: false,
        whatsappConnected: false,
      }),
    ).toBe(stepIndex("whatsapp"));
    expect(
      clampOnboardingToWhatsApp({
        step: stepIndex("team"),
        reviewMode: false,
        whatsappConnected: true,
      }),
    ).toBe(stepIndex("team"));
    expect(
      clampOnboardingToWhatsApp({
        step: stepIndex("finish"),
        reviewMode: true,
        whatsappConnected: false,
      }),
    ).toBe(stepIndex("finish"));
  });
});

describe("passo whatsapp_avisos", () => {
  it("só aparece com WhatsApp oficial ligado", () => {
    expect(stepVisible("whatsapp_avisos", ctx())).toBe(false);
    expect(stepVisible("whatsapp_avisos", ctx({ officialWhatsAppConnected: true }))).toBe(true);
    expect(stepVisible("whatsapp", ctx())).toBe(true);
  });

  it("pula avisos ao avançar se o oficial não estiver ligado", () => {
    const fromWhatsapp = stepIndex("whatsapp");
    const next = adjacentStepIndex(fromWhatsapp, 1, ctx());
    expect(next).toBe(stepIndex("ai_personality"));
  });

  it("entra em avisos quando o oficial está ligado", () => {
    const fromWhatsapp = stepIndex("whatsapp");
    const next = adjacentStepIndex(fromWhatsapp, 1, ctx({ officialWhatsAppConnected: true }));
    expect(next).toBe(stepIndex("whatsapp_avisos"));
  });
});

describe("passos instagram e messenger", () => {
  it("só aparecem com inboxSocial (Recepção/Operação)", () => {
    expect(stepVisible("instagram", ctx())).toBe(false);
    expect(stepVisible("messenger", ctx())).toBe(false);
    expect(stepVisible("instagram", ctx({ inboxSocial: true }))).toBe(true);
    expect(stepVisible("messenger", ctx({ inboxSocial: true }))).toBe(true);
  });

  it("no Começar, WhatsApp sem oficial pula avisos e IG/Messenger", () => {
    const next = adjacentStepIndex(stepIndex("whatsapp"), 1, ctx());
    expect(next).toBe(stepIndex("ai_personality"));
  });

  it("no Começar, depois dos avisos vai para a IA", () => {
    const next = adjacentStepIndex(
      stepIndex("whatsapp_avisos"),
      1,
      ctx({ officialWhatsAppConnected: true }),
    );
    expect(next).toBe(stepIndex("ai_personality"));
  });

  it("na Recepção, WhatsApp sem oficial vai para Instagram", () => {
    const next = adjacentStepIndex(stepIndex("whatsapp"), 1, ctx({ inboxSocial: true }));
    expect(next).toBe(stepIndex("instagram"));
  });

  it("na Recepção, avisos seguem para Instagram e depois Messenger", () => {
    const afterAvisos = adjacentStepIndex(
      stepIndex("whatsapp_avisos"),
      1,
      ctx({ officialWhatsAppConnected: true, inboxSocial: true }),
    );
    expect(afterAvisos).toBe(stepIndex("instagram"));
    const afterIg = adjacentStepIndex(
      stepIndex("instagram"),
      1,
      ctx({ officialWhatsAppConnected: true, inboxSocial: true }),
    );
    expect(afterIg).toBe(stepIndex("messenger"));
    const afterMs = adjacentStepIndex(
      stepIndex("messenger"),
      1,
      ctx({ officialWhatsAppConnected: true, inboxSocial: true }),
    );
    expect(afterMs).toBe(stepIndex("ai_personality"));
  });
});

describe("retorno OAuth do guia", () => {
  it("grava o passo certo por canal", () => {
    expect(onboardingStepAfterOAuth("whatsapp")).toBe("whatsapp_avisos");
    expect(onboardingStepAfterOAuth("instagram")).toBe("instagram");
    expect(onboardingStepAfterOAuth("facebook")).toBe("messenger");
    expect(onboardingStepAfterOAuth("tiktok")).toBeNull();
  });
});

describe("passo ai_followup", () => {
  it("fica entre agendamento e atendentes", () => {
    const c = ctx();
    expect(adjacentStepIndex(stepIndex("scheduling"), 1, c)).toBe(stepIndex("ai_followup"));
    expect(adjacentStepIndex(stepIndex("ai_followup"), 1, c)).toBe(stepIndex("team"));
    expect(adjacentStepIndex(stepIndex("ai_followup"), -1, c)).toBe(stepIndex("scheduling"));
    expect(stepVisible("ai_followup", c)).toBe(true);
  });
});

describe("guia conforme o plano pago", () => {
  it("Começar não mostra Instagram nem Messenger", () => {
    const c = ctxFromPlan("comecar");
    const ids = ONBOARDING_STEPS.filter((s) => stepVisible(s.id, c)).map((s) => s.id);
    expect(ids).not.toContain("instagram");
    expect(ids).not.toContain("messenger");
    expect(adjacentStepIndex(stepIndex("whatsapp"), 1, c)).toBe(stepIndex("ai_personality"));
  });

  it("Recepção e Operação mostram Direct e Messenger com pular na sequência", () => {
    for (const plan of ["recepcao", "operacao"] as const) {
      const c = ctxFromPlan(plan, true);
      expect(stepVisible("instagram", c)).toBe(true);
      expect(stepVisible("messenger", c)).toBe(true);
      expect(capabilitiesForPlan(plan).chat_whatsapp_qr).toBe(true);
      expect(adjacentStepIndex(stepIndex("whatsapp_avisos"), 1, c)).toBe(stepIndex("instagram"));
      expect(adjacentStepIndex(stepIndex("instagram"), 1, c)).toBe(stepIndex("messenger"));
    }
  });
});
