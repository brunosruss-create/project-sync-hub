import { describe, expect, it } from "vitest";
import {
  checkoutPathForPlan,
  destinationAfterAuth,
  isProductPlanId,
  resolveAuthCallbackDestination,
  resolveAuthContinuePath,
  safeRedirect,
} from "@/lib/auth-redirect";

describe("auth-redirect", () => {
  it("só aceita path interno", () => {
    expect(safeRedirect("/settings/plano/checkout?plan=recepcao")).toBe(
      "/settings/plano/checkout?plan=recepcao",
    );
    expect(safeRedirect("https://evil.example/phish")).toBeNull();
    expect(safeRedirect("//evil.example")).toBeNull();
  });

  it("monta checkout a partir do plano", () => {
    expect(isProductPlanId("recepcao")).toBe(true);
    expect(isProductPlanId("clinica")).toBe(false);
    expect(checkoutPathForPlan("operacao")).toBe("/settings/plano/checkout?plan=operacao");
  });

  it("next do convite de afiliado", () => {
    expect(resolveAuthContinuePath(new URLSearchParams("next=/afiliado/onboarding"))).toBe(
      "/afiliado/onboarding",
    );
    expect(destinationAfterAuth("/afiliado/onboarding", false)).toBe("/afiliado/onboarding");
    expect(destinationAfterAuth("/afiliado/onboarding", true)).toBe("/afiliado/onboarding");
  });

  it("prioridade redirect > plan", () => {
    const search = new URLSearchParams(
      "plan=comecar&redirect=/settings/plano/checkout?plan=recepcao",
    );
    expect(resolveAuthContinuePath(search)).toBe("/settings/plano/checkout?plan=recepcao");
    expect(resolveAuthContinuePath(new URLSearchParams("plan=comecar"))).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
    expect(resolveAuthContinuePath(new URLSearchParams("plan=comecar&currency=usd"))).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
    expect(resolveAuthContinuePath(new URLSearchParams("plan=comecar&lang=es"))).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
  });

  it("login ignora plan e redirect de cobrança", () => {
    expect(
      resolveAuthContinuePath(new URLSearchParams("plan=recepcao"), { login: true }),
    ).toBeNull();
    expect(
      resolveAuthContinuePath(
        new URLSearchParams("redirect=/settings/plano/checkout?plan=recepcao"),
        { login: true },
      ),
    ).toBeNull();
    expect(resolveAuthContinuePath(new URLSearchParams("redirect=/inbox"), { login: true })).toBe(
      "/inbox",
    );
  });

  it("callback preserva plano no destino (storage ou query)", () => {
    expect(
      resolveAuthCallbackDestination(new URLSearchParams("plan=comecar"), null),
    ).toBe("/settings/plano/checkout?plan=comecar");
    expect(
      resolveAuthCallbackDestination(
        new URLSearchParams("plan=comecar"),
        "/settings/plano/checkout?plan=recepcao",
      ),
    ).toBe("/settings/plano/checkout?plan=recepcao");
  });

  it("super admin e assinante não seguem para o checkout depois do login", () => {
    expect(destinationAfterAuth("/settings/plano/checkout?plan=comecar", true)).toBe("/dashboard");
    expect(destinationAfterAuth("/settings/plano/checkout?plan=comecar", false, true)).toBe(
      "/dashboard",
    );
    expect(destinationAfterAuth("/settings/plano/checkout?plan=comecar", false)).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
  });
});
