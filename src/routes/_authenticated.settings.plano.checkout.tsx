import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { SettingsLayout, buttonSecondary, card } from "@/features/settings/settings-layout";
import {
  formatBrl,
  MARKETING_PLANS,
  type MarketingPlanId,
} from "@/features/marketing/plans";
import { PRODUCT_PLAN_IDS, PRODUCT_PLAN_LABELS, type ProductPlanId } from "@/lib/workspace-plan";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";

const SearchSchema = z.object({
  plan: z.enum(PRODUCT_PLAN_IDS).default("recepcao"),
});

export const Route = createFileRoute("/_authenticated/settings/plano/checkout")({
  validateSearch: (search) => SearchSchema.parse(search),
  component: CheckoutStubPage,
});

function marketingIdFor(plan: ProductPlanId): MarketingPlanId {
  return plan === "operacao" ? "clinica" : plan;
}

function CheckoutStubPage() {
  const { plan } = Route.useSearch();
  const { planLabel } = useWorkspacePlan();
  const marketing = MARKETING_PLANS.find((p) => p.id === marketingIdFor(plan));

  return (
    <SettingsLayout
      title="Checkout"
      description="O pagamento ainda não está ligado. Quando estiver, você conclui a assinatura nesta tela."
    >
      <div style={{ ...card, maxWidth: 480 }}>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Plano escolhido</div>
        <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>
          {PRODUCT_PLAN_LABELS[plan]}
        </div>
        {marketing ? (
          <p style={{ fontSize: 14, color: "var(--text-muted)", margin: "8px 0 0" }}>
            {formatBrl(marketing.price)}
            {marketing.period} · hoje você está no {planLabel}.
          </p>
        ) : null}
        <p style={{ fontSize: 14, margin: "16px 0 0" }}>
          Pagamento em breve. Nada foi cobrado.
        </p>
        <Link
          to="/settings/plano"
          style={{ ...buttonSecondary, textDecoration: "none", marginTop: 16, display: "inline-flex" }}
        >
          Voltar aos planos
        </Link>
      </div>
    </SettingsLayout>
  );
}
