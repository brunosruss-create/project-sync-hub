import { describe, expect, it } from "vitest";
import {
  hasActiveSubscription,
  isCheckoutReturnSearch,
  mustSubscribeToUseApp,
  resolveAppAccess,
} from "@/lib/app-access-gate";

describe("mustSubscribeToUseApp", () => {
  it("agente nunca é travado no checkout", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: false,
      }),
    ).toBe(false);
  });

  it("dono novo (incomplete) fica no checkout", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
      }),
    ).toBe(true);
  });

  it("legado sem status, ainda no primeiro acesso, também paga antes do guia", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: null,
        shouldOnboard: true,
        isWorkspaceOwner: true,
      }),
    ).toBe(true);
  });

  it("legado já estabelecido continua no app sem Stripe", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: null,
        shouldOnboard: false,
        isWorkspaceOwner: true,
      }),
    ).toBe(false);
  });

  it("cancelado não entra mesmo depois do guia", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: "canceled",
        shouldOnboard: false,
        isWorkspaceOwner: true,
      }),
    ).toBe(true);
  });

  it("pago ou comped libera o guia", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: "active",
        shouldOnboard: true,
        isWorkspaceOwner: true,
      }),
    ).toBe(false);
    expect(hasActiveSubscription("comped")).toBe(true);
  });

  it("super admin nunca é mandado ao Stripe", () => {
    expect(
      mustSubscribeToUseApp({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        isSuperAdmin: true,
      }),
    ).toBe(false);
  });
});

describe("resolveAppAccess affiliate", () => {
  it("rota /afiliado não manda para o checkout", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/afiliado",
      }),
    ).toEqual({ redirectTo: null, shell: "affiliate" });
  });

  it("rota /afiliado/onboarding fica no shell do afiliado", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/afiliado/onboarding",
      }),
    ).toEqual({ redirectTo: null, shell: "affiliate" });
  });
});

describe("resolveAppAccess", () => {
  it("voltar do checkout sem pagar volta para os planos, não para o onboarding", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/onboarding",
      }),
    ).toEqual({ redirectTo: "/settings/plano", shell: "billing" });
    expect(
      resolveAppAccess({
        subscriptionStatus: null,
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/dashboard",
      }),
    ).toEqual({ redirectTo: "/settings/plano", shell: "billing" });
  });

  it("super admin entra no app, não no checkout nem no guia", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: null,
        shouldOnboard: true,
        isWorkspaceOwner: true,
        isSuperAdmin: true,
        path: "/dashboard",
      }),
    ).toEqual({ redirectTo: null, shell: "app" });
  });

  it("depois de pagar, o guia abre se a pessoa estiver no app", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "active",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/dashboard",
      }),
    ).toEqual({ redirectTo: "/onboarding", shell: "onboarding" });
  });

  it("reconhece sid do Checkout hospedado (ok sozinho = upgrade in-app)", () => {
    expect(isCheckoutReturnSearch({ ok: true, sid: "cs_test_1" })).toBe(true);
    expect(isCheckoutReturnSearch("ok=1&sid=cs_test_1")).toBe(true);
    expect(isCheckoutReturnSearch({ ok: true })).toBe(false);
    expect(isCheckoutReturnSearch({ need: "conversations" })).toBe(false);
  });

  it("upgrade in-app (?ok= sem sid) não manda pro onboarding", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "active",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/settings/plano",
        checkoutReturn: false,
      }),
    ).toEqual({ redirectTo: "/onboarding", shell: "onboarding" });
    expect(
      resolveAppAccess({
        subscriptionStatus: "active",
        shouldOnboard: false,
        isWorkspaceOwner: true,
        path: "/settings/plano",
        checkoutReturn: false,
      }),
    ).toEqual({ redirectTo: null, shell: "app" });
  });

  it("volta do Stripe (?ok=1) manda pro onboarding (Purchase dispara no layout)", () => {
    expect(
      resolveAppAccess({
        subscriptionStatus: "active",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/settings/plano",
        checkoutReturn: true,
      }),
    ).toEqual({ redirectTo: "/onboarding", shell: "onboarding" });
    expect(
      resolveAppAccess({
        subscriptionStatus: "incomplete",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/settings/plano",
        checkoutReturn: true,
      }),
    ).toEqual({ redirectTo: "/onboarding", shell: "onboarding" });
    expect(
      resolveAppAccess({
        subscriptionStatus: "active",
        shouldOnboard: true,
        isWorkspaceOwner: true,
        path: "/onboarding",
        checkoutReturn: true,
      }),
    ).toEqual({ redirectTo: null, shell: "onboarding" });
  });
});
