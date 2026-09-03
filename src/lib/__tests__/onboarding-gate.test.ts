import { describe, expect, it } from "vitest";
import { resolveOnboardingGate } from "@/lib/onboarding-gate";

describe("resolveOnboardingGate", () => {
  it("dono novo, sem flag e sem contatos, entra no guia", () => {
    expect(
      resolveOnboardingGate({
        onboardingCompleted: false,
        isWorkspaceOwner: true,
        contactCount: 0,
      }),
    ).toEqual({ completed: false, shouldOnboard: true });
  });

  it("flag marcada encerra o guia mesmo sem contatos", () => {
    expect(
      resolveOnboardingGate({
        onboardingCompleted: true,
        isWorkspaceOwner: true,
        contactCount: 0,
      }),
    ).toEqual({ completed: true, shouldOnboard: false });
  });

  it("tenant antigo com conversas não é trancado no guia", () => {
    expect(
      resolveOnboardingGate({
        onboardingCompleted: false,
        isWorkspaceOwner: true,
        contactCount: 3,
      }),
    ).toEqual({ completed: true, shouldOnboard: false });
  });

  it("agente / membro de outro workspace nunca é forçado", () => {
    expect(
      resolveOnboardingGate({
        onboardingCompleted: false,
        isWorkspaceOwner: false,
        contactCount: 0,
      }),
    ).toEqual({ completed: false, shouldOnboard: false });
  });
});
