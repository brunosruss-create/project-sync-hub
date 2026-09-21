import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { AppSidebar } from "@/components/app-sidebar";
import { AppTopbar } from "@/components/app-topbar";
import { CommandPalette } from "@/components/command-palette";
import { useInboundNotifier } from "@/hooks/use-inbound-notifier";
import { SupportAccessBanner } from "@/features/support/support-access-banner";
import { ConversationQuotaBanner } from "@/components/conversation-quota-banner";
import { BrandLockup } from "@/components/brand-mark";
import { getOnboardingStatus } from "@/lib/onboarding.functions";
import { claimAffiliateSession } from "@/lib/affiliates.functions";
import { readStoredReferralCode } from "@/lib/affiliate-commission";
import { isAffiliatePath, isBillingPath, isCheckoutReturnSearch, resolveAppAccess } from "@/lib/app-access-gate";
import { hasPaidEntitlement } from "@/lib/stripe-plan";
import { CheckoutMetaConversion } from "@/features/settings/checkout-meta-conversion";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { LocaleProvider, useLocale } from "@/i18n/locale-provider";

export const Route = createFileRoute("/_authenticated")({
  // Sessão vive no localStorage: no servidor não há cookie. beforeLoad só
  // decide no browser — senão o SSR mandaria todo mundo para o login.
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      const next = `${window.location.pathname}${window.location.search}`;
      const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
      throw redirect({ href: `/login?redirect=${encodeURIComponent(safe)}` });
    }
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  return (
    <LocaleProvider>
      <AuthenticatedLayoutInner />
    </LocaleProvider>
  );
}

function AuthenticatedLayoutInner() {
  const { t } = useLocale();
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search });
  const checkoutReturn = isCheckoutReturnSearch(search);
  const checkoutSid =
    search && typeof search === "object" && typeof (search as { sid?: unknown }).sid === "string"
      ? (search as { sid: string }).sid
      : undefined;
  const isOnboarding = path === "/onboarding";
  const planQ = useWorkspacePlan();
  const { isSuperAdmin, loading: superAdminLoading } = useIsSuperAdmin();
  const getOnboardingStatusFn = useServerFn(getOnboardingStatus);
  const claimAffFn = useServerFn(claimAffiliateSession);
  const claimQ = useQuery({
    queryKey: ["affiliate", "session", user?.id],
    queryFn: () => claimAffFn({ data: { code: readStoredReferralCode() ?? undefined } }),
    enabled: !!user,
    staleTime: 60_000,
  });
  const onboardingQ = useQuery({
    queryKey: ["onboarding-status"],
    queryFn: () => getOnboardingStatusFn(),
    enabled: !!user,
    staleTime: 30_000,
  });
  const isAffiliateUser = claimQ.data?.isAffiliate === true;
  const needsAffiliateOnboarding = claimQ.data?.needsOnboarding === true;
  const unpaidOwner =
    !!user &&
    !isSuperAdmin &&
    !planQ.isLoading &&
    !hasPaidEntitlement(planQ.data?.subscriptionStatus);
  const access =
    user && path === "/afiliado" && needsAffiliateOnboarding
      ? { redirectTo: "/afiliado/onboarding" as const, shell: "affiliate" as const }
      : user && isAffiliatePath(path)
      ? { redirectTo: null as null, shell: "affiliate" as const }
      : user && isAffiliateUser && needsAffiliateOnboarding && !isBillingPath(path)
        ? { redirectTo: "/afiliado/onboarding" as const, shell: "affiliate" as const }
      : user && isAffiliateUser && unpaidOwner && !isBillingPath(path)
        ? { redirectTo: "/afiliado" as const, shell: "affiliate" as const }
        : user && !onboardingQ.isLoading && !planQ.isLoading && !superAdminLoading
          ? resolveAppAccess({
              subscriptionStatus: planQ.data?.subscriptionStatus,
              shouldOnboard: !!onboardingQ.data?.should_onboard,
              isWorkspaceOwner: !!onboardingQ.data?.is_workspace_owner,
              isSuperAdmin,
              path,
              checkoutReturn,
            })
          : null;

  // Notificações globais (title, som, web push) — hook único no layout raiz.
  // Chama sempre; o hook decide internamente se dispara efeitos.
  useInboundNotifier();

  React.useEffect(() => {
    if (!loading && !user) navigate({ to: "/login" });
  }, [loading, user, navigate]);

  React.useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("is_blocked")
        .eq("id", user.id)
        .maybeSingle();
      if (cancelled) return;
      if (data?.is_blocked) {
        toast.error("Sua conta foi bloqueada por um administrador.");
        await signOut();
        navigate({ to: "/login" });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, signOut, navigate]);

  React.useEffect(() => {
    if (!access?.redirectTo) return;
    if (access.redirectTo === "/onboarding" && checkoutReturn) {
      void navigate({
        to: "/onboarding",
        search: {
          ok: true,
          ...(checkoutSid ? { sid: checkoutSid } : {}),
        },
      });
      return;
    }
    void navigate({ to: access.redirectTo });
  }, [access?.redirectTo, navigate, checkoutReturn, checkoutSid]);

  const waitingAccess =
    !!user &&
    !isAffiliatePath(path) &&
    (onboardingQ.isLoading ||
      planQ.isLoading ||
      superAdminLoading ||
      (claimQ.isLoading && !isBillingPath(path)) ||
      (access?.redirectTo != null && path !== access.redirectTo));

  const purchaseBeacon =
    checkoutReturn && !isSuperAdmin ? (
      <CheckoutMetaConversion sid={checkoutSid} plan={planQ.data?.plan ?? "comecar"} />
    ) : null;

  if (loading || !user || waitingAccess) {
    return (
      <>
        {purchaseBeacon}
        <div
          className="flex min-h-screen items-center justify-center"
          style={{ background: "var(--bg-base)" }}
        >
          <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>
        </div>
      </>
    );
  }

  if (access?.shell === "onboarding" || isOnboarding) {
    return <Outlet />;
  }

  if (access?.shell === "affiliate" || isAffiliatePath(path)) {
    return <Outlet />;
  }

  if (access?.shell === "billing") {
    return (
      <div className="flex min-h-screen flex-col" style={{ background: "var(--bg-base)" }}>
        <header
          className="flex items-center justify-between"
          style={{
            height: 48,
            padding: "0 20px",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <BrandLockup markSize={22} wordHeight={14} />
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => navigate({ to: "/login" }));
            }}
            style={{
              fontSize: 13,
              color: "var(--text-muted)",
              background: "none",
              border: 0,
              cursor: "pointer",
            }}
          >
            {t("common.logout")}
          </button>
        </header>
        <main className="flex-1" style={{ padding: 24 }}>
          <Outlet />
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden" style={{ background: "var(--bg-base)" }}>
      <AppSidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <AppTopbar />
        <SupportAccessBanner />
        <ConversationQuotaBanner />
        <main
          className="flex-1 overflow-y-auto"
          style={{ padding: 24, background: "var(--bg-base)" }}
        >
          <div className="page-enter">
            <Outlet />
          </div>
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
