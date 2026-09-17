import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { ManagerOnly } from "@/components/manager-only";
import { SettingsLayout, buttonSecondary, card } from "@/features/settings/settings-layout";
import { getSuggestedBillingCurrency } from "@/lib/billing-currency.functions";
import { formatPlanPrice } from "@/lib/billing-pricing";
import { PRODUCT_PLAN_IDS, PRODUCT_PLAN_LABELS } from "@/lib/workspace-plan";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { createCheckoutSession } from "@/lib/stripe.functions";
import { useLocale } from "@/i18n/locale-provider";

const SearchSchema = z.object({
  plan: z.enum(PRODUCT_PLAN_IDS).catch("recepcao"),
});

export const Route = createFileRoute("/_authenticated/settings/plano/checkout")({
  validateSearch: zodValidator(SearchSchema),
  loader: () => getSuggestedBillingCurrency(),
  component: () => (
    <ManagerOnly>
      <CheckoutPage />
    </ManagerOnly>
  ),
});

function CheckoutPage() {
  const { t, locale } = useLocale();
  const { plan } = Route.useSearch();
  const { currency } = Route.useLoaderData();
  const navigate = useNavigate();
  const { planLabel, data } = useWorkspacePlan();
  const { isSuperAdmin, loading: superAdminLoading } = useIsSuperAdmin();
  const startCheckout = useServerFn(createCheckoutSession);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (superAdminLoading) return;
    if (isSuperAdmin) {
      void navigate({ to: "/dashboard" });
      return;
    }
    let cancelled = false;
    void startCheckout({ data: { plan } })
      .then((result) => {
        if (cancelled) return;
        if ("url" in result && result.url) {
          window.location.href = result.url;
          return;
        }
        void navigate({ to: "/settings/plano", search: { ok: true } });
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "Não foi possível abrir o pagamento.");
      });
    return () => {
      cancelled = true;
    };
  }, [plan, startCheckout, navigate, isSuperAdmin, superAdminLoading]);

  return (
    <SettingsLayout
      title={t("plans.checkout")}
      description={
        data?.catalogReady
          ? "Vamos te levar ao Stripe para concluir a assinatura."
          : "O pagamento ainda não está ligado neste ambiente."
      }
    >
      <div style={{ ...card, maxWidth: 480 }}>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Plano escolhido</div>
        <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>
          {PRODUCT_PLAN_LABELS[plan]}
        </div>
        {currency ? (
          <p style={{ fontSize: 14, color: "var(--text-muted)", margin: "8px 0 0" }}>
            {formatPlanPrice(plan, currency, locale)}
            {locale === "en" ? "/mo" : locale === "es" ? "/mes" : "/mês"}
            {data?.paid === false
              ? " · assine para entrar no sistema."
              : ` · hoje você está no ${planLabel}.`}
          </p>
        ) : null}
        {error ? (
          <p style={{ fontSize: 14, margin: "16px 0 0", color: "#B91C1C" }}>{error}</p>
        ) : (
          <p className="flex items-center" style={{ fontSize: 14, margin: "16px 0 0", gap: 8 }}>
            <Loader2 size={14} className="animate-spin" />
            Abrindo o pagamento…
          </p>
        )}
        <Link
          to="/settings/plano"
          search={{}}
          style={{
            ...buttonSecondary,
            textDecoration: "none",
            marginTop: 16,
            display: "inline-flex",
          }}
        >
          Escolher outro plano
        </Link>
      </div>
    </SettingsLayout>
  );
}
