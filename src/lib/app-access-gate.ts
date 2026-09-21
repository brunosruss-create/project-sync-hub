import { hasPaidEntitlement, PAID_SUBSCRIPTION_STATUSES } from "@/lib/stripe-plan";

export function isBillingPath(path: string): boolean {
  return path === "/settings/plano" || path.startsWith("/settings/plano/");
}

export function isAffiliatePath(path: string): boolean {
  return path === "/afiliado" || path.startsWith("/afiliado/");
}

/** Status que o Stripe (ou o Super Admin) gravou — null legado não conta. */
export function hasActiveSubscription(status: string | null | undefined): boolean {
  return (PAID_SUBSCRIPTION_STATUSES as readonly string[]).includes(status ?? "");
}

/**
 * Dono sem assinatura de verdade não entra no guia nem no app.
 * Legado (status null) só passa se o workspace já não for o primeiro acesso.
 */
export function mustSubscribeToUseApp(input: {
  subscriptionStatus: string | null | undefined;
  shouldOnboard: boolean;
  isWorkspaceOwner: boolean;
  isSuperAdmin?: boolean;
}): boolean {
  if (input.isSuperAdmin) return false;
  if (!input.isWorkspaceOwner) return false;
  if (!hasPaidEntitlement(input.subscriptionStatus)) return true;
  return input.shouldOnboard && !hasActiveSubscription(input.subscriptionStatus);
}

/** Volta do Checkout hospedado do Stripe (`success_url` inclui `sid=cs_…`). */
export function isCheckoutReturnSearch(search: unknown): boolean {
  if (typeof search === "string") {
    const raw = search.startsWith("?") ? search.slice(1) : search;
    const q = new URLSearchParams(raw);
    const sid = q.get("sid")?.trim();
    return Boolean(sid);
  }
  if (search && typeof search === "object") {
    const s = search as { sid?: unknown };
    return typeof s.sid === "string" && s.sid.trim().length > 0;
  }
  return false;
}

export function resolveAppAccess(input: {
  subscriptionStatus: string | null | undefined;
  shouldOnboard: boolean;
  isWorkspaceOwner: boolean;
  isSuperAdmin?: boolean;
  path: string;
  checkoutReturn?: boolean;
}): { redirectTo: "/settings/plano" | "/onboarding" | null; shell: "billing" | "onboarding" | "app" | "affiliate" } {
  if (input.isSuperAdmin) {
    return { redirectTo: null, shell: "app" };
  }
  if (isAffiliatePath(input.path)) {
    return { redirectTo: null, shell: "affiliate" };
  }
  const billing = isBillingPath(input.path);
  const onboarding = input.path === "/onboarding";

  /** Volta do Stripe: webhook pode demorar; confia em ?ok=/sid e segue pro guia. */
  if (
    input.checkoutReturn &&
    input.isWorkspaceOwner &&
    (billing || onboarding) &&
    input.shouldOnboard
  ) {
    return {
      redirectTo: onboarding ? null : "/onboarding",
      shell: "onboarding",
    };
  }

  if (mustSubscribeToUseApp(input)) {
    return { redirectTo: billing ? null : "/settings/plano", shell: "billing" };
  }
  if (input.shouldOnboard) {
    return {
      redirectTo: onboarding ? null : "/onboarding",
      shell: "onboarding",
    };
  }
  return { redirectTo: null, shell: "app" };
}
