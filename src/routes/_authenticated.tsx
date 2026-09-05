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
import { getOnboardingStatus } from "@/lib/onboarding.functions";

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
  const { user, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isOnboarding = path === "/onboarding";
  const isBilling = path === "/settings/plano" || path.startsWith("/settings/plano/");
  const getOnboardingStatusFn = useServerFn(getOnboardingStatus);
  const onboardingQ = useQuery({
    queryKey: ["onboarding-status"],
    queryFn: () => getOnboardingStatusFn(),
    enabled: !!user,
    staleTime: 30_000,
  });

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
    if (!user || onboardingQ.isLoading) return;
    if (!onboardingQ.data?.should_onboard) return;
    if (isOnboarding || isBilling) return;
    navigate({ to: "/onboarding" });
  }, [user, onboardingQ.isLoading, onboardingQ.data?.should_onboard, isOnboarding, isBilling, navigate]);

  const waitingOnboarding =
    !!user &&
    !isOnboarding &&
    !isBilling &&
    (onboardingQ.isLoading || !!onboardingQ.data?.should_onboard);

  if (loading || !user || waitingOnboarding) {
    return (
      <div
        className="flex min-h-screen items-center justify-center"
        style={{ background: "var(--bg-base)" }}
      >
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>
      </div>
    );
  }

  if (isOnboarding) {
    return <Outlet />;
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
