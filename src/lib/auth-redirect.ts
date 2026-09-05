import { isBillingPath } from "@/lib/app-access-gate";
import { PRODUCT_PLAN_IDS, type ProductPlanId } from "@/lib/workspace-plan";

export const AUTH_REDIRECT_STORAGE_KEY = "zf:auth-redirect";

export function safeRedirect(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export function isProductPlanId(raw: string | null | undefined): raw is ProductPlanId {
  return typeof raw === "string" && (PRODUCT_PLAN_IDS as readonly string[]).includes(raw);
}

export function checkoutPathForPlan(plan: ProductPlanId): string {
  return `/settings/plano/checkout?plan=${plan}`;
}

export function rememberAuthRedirect(path: string | null | undefined): void {
  if (typeof window === "undefined") return;
  const safe = safeRedirect(path);
  try {
    if (safe) window.sessionStorage.setItem(AUTH_REDIRECT_STORAGE_KEY, safe);
    else window.sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
  } catch {
    /* ignore quota / private mode */
  }
}

export function consumeAuthRedirect(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = safeRedirect(window.sessionStorage.getItem(AUTH_REDIRECT_STORAGE_KEY));
    window.sessionStorage.removeItem(AUTH_REDIRECT_STORAGE_KEY);
    return stored;
  } catch {
    return null;
  }
}

export function peekAuthRedirect(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return safeRedirect(window.sessionStorage.getItem(AUTH_REDIRECT_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Destino pós-login: ?redirect=…, senão ?plan=… → checkout, senão o que já estava no sessionStorage. */
export function resolveAuthContinuePath(search: URLSearchParams = new URLSearchParams()): string | null {
  const fromQuery = safeRedirect(search.get("redirect"));
  if (fromQuery) return fromQuery;
  const plan = search.get("plan");
  if (isProductPlanId(plan)) return checkoutPathForPlan(plan);
  return peekAuthRedirect();
}

/** Super Admin não entra no funil de pagamento nem no guia de cliente. */
export function destinationAfterAuth(
  path: string | null | undefined,
  isSuperAdmin = false,
): string {
  const dest = safeRedirect(path) ?? "/dashboard";
  if (isSuperAdmin && (isBillingPath(dest) || dest === "/onboarding" || dest.startsWith("/onboarding?"))) {
    return "/dashboard";
  }
  return dest;
}

export function goAfterAuth(path: string | null | undefined, isSuperAdmin = false): void {
  const dest = destinationAfterAuth(path, isSuperAdmin);
  if (typeof window !== "undefined") window.location.assign(dest);
}

export async function goAfterAuthCheckingAdmin(path: string | null | undefined): Promise<void> {
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase.rpc("is_super_admin");
    goAfterAuth(path, data === true);
  } catch {
    goAfterAuth(path, false);
  }
}
