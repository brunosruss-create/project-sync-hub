import { describe, expect, it } from "vitest";
import {
  checkoutPathForPlan,
  destinationAfterAuth,
  isProductPlanId,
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

  it("prioridade redirect > plan", () => {
    const search = new URLSearchParams("plan=comecar&redirect=/settings/plano/checkout?plan=recepcao");
    expect(resolveAuthContinuePath(search)).toBe("/settings/plano/checkout?plan=recepcao");
    expect(resolveAuthContinuePath(new URLSearchParams("plan=comecar"))).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
  });

  it("super admin não segue para o checkout depois do login", () => {
    expect(destinationAfterAuth("/settings/plano/checkout?plan=comecar", true)).toBe("/dashboard");
    expect(destinationAfterAuth("/settings/plano/checkout?plan=comecar", false)).toBe(
      "/settings/plano/checkout?plan=comecar",
    );
  });
});
