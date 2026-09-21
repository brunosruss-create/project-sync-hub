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

/**
 * OAuth (Google) — URL **sem query** para bater com a allowlist do Supabase
 * (`http://localhost:8080/auth/callback`). Plano fica no sessionStorage antes do clique.
 */
export function authOAuthCallbackUrl(): string {
  if (typeof window === "undefined") return "/auth/callback";
  return `${window.location.origin}/auth/callback`;
}

/** Confirmação de e-mail — pode incluir `plan` na query (link mágico). */
export function authCallbackRedirectUrl(search?: URLSearchParams): string {
  if (typeof window === "undefined") return "/auth/callback";
  const params = new URLSearchParams();
  const plan = search?.get("plan") ?? null;
  if (isProductPlanId(plan)) params.set("plan", plan);
  const q = params.toString();
  return `${window.location.origin}/auth/callback${q ? `?${q}` : ""}`;
}

/** Destino pós `/auth/callback`: storage > next > plan na URL. */
export function resolveAuthCallbackDestination(
  search: URLSearchParams,
  storedDest: string | null | undefined,
): string | null {
  const fromStore = safeRedirect(storedDest ?? null);
  if (fromStore) return fromStore;
  const fromNext = safeRedirect(search.get("next"));
  if (fromNext) return fromNext;
  const plan = search.get("plan");
  if (isProductPlanId(plan)) return checkoutPathForPlan(plan);
  return null;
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

function isOnboardingPath(path: string): boolean {
  return path === "/onboarding" || path.startsWith("/onboarding?");
}

function isAffiliateDest(path: string): boolean {
  return path === "/afiliado" || path.startsWith("/afiliado/");
}

/**
 * Destino pós-auth.
 * Login ignora ?plan= e redirect de cobrança — cliente existente vai à home.
 * Signup ainda usa ?plan= → checkout (conta nova).
 */
export function resolveAuthContinuePath(
  search: URLSearchParams = new URLSearchParams(),
  opts: { login?: boolean } = {},
): string | null {
  const fromNext = safeRedirect(search.get("next"));
  if (fromNext) return fromNext;
  const fromQuery = safeRedirect(search.get("redirect"));
  if (fromQuery && !(opts.login && isBillingPath(fromQuery))) return fromQuery;
  if (!opts.login) {
    const plan = search.get("plan");
    if (isProductPlanId(plan)) {
      return checkoutPathForPlan(plan);
    }
  }
  const peeked = peekAuthRedirect();
  if (peeked && !(opts.login && isBillingPath(peeked))) return peeked;
  return null;
}

/** Super Admin e quem já tem plano não entram no checkout depois do login. */
export function destinationAfterAuth(
  path: string | null | undefined,
  isSuperAdmin = false,
  alreadySubscribed = false,
): string {
  const dest = safeRedirect(path) ?? "/dashboard";
  if (isAffiliateDest(dest)) return dest;
  if (isSuperAdmin && (isBillingPath(dest) || isOnboardingPath(dest))) {
    return "/dashboard";
  }
  if (alreadySubscribed && isBillingPath(dest)) {
    return "/dashboard";
  }
  return dest;
}

export function goAfterAuth(
  path: string | null | undefined,
  isSuperAdmin = false,
  alreadySubscribed = false,
): void {
  const dest = destinationAfterAuth(path, isSuperAdmin, alreadySubscribed);
  if (typeof window !== "undefined") window.location.assign(dest);
}

export async function goAfterAuthCheckingAdmin(path: string | null | undefined): Promise<void> {
  try {
    const { supabase } = await import("@/integrations/supabase/client");
    const { hasPaidEntitlement } = await import("@/lib/stripe-plan");
    const [{ data: admin }, { data: sessionData }] = await Promise.all([
      supabase.rpc("is_super_admin"),
      supabase.auth.getUser(),
    ]);
    let alreadySubscribed = false;
    const userId = sessionData.user?.id;
    if (userId) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("subscription_status")
        .eq("id", userId)
        .maybeSingle();
      alreadySubscribed = hasPaidEntitlement(
        (profile as { subscription_status?: string | null } | null)?.subscription_status,
      );
    }
    goAfterAuth(path, admin === true, alreadySubscribed);
  } catch {
    goAfterAuth(path, false);
  }
}
