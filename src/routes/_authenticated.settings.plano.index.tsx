import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Minus } from "lucide-react";
import { z } from "zod";
import { SettingsLayout, buttonPrimary, card } from "@/features/settings/settings-layout";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import {
  formatBrl,
  MARKETING_PLANS,
  META_FEE_NOTE,
  type MarketingPlanId,
} from "@/features/marketing/plans";
import {
  isUpgradeNeed,
  isPlanAbove,
  suggestedPlanForNeed,
  upgradeNeedCopy,
} from "@/lib/plan-upgrade";
import type { ProductPlanId } from "@/lib/workspace-plan";
import { PRODUCT_PLAN_LABELS } from "@/lib/workspace-plan";

const SearchSchema = z.object({
  need: z
    .string()
    .optional()
    .transform((v) => (isUpgradeNeed(v) ? v : undefined)),
});

export const Route = createFileRoute("/_authenticated/settings/plano/")({
  validateSearch: (search) => SearchSchema.parse(search),
  component: PlanoPage,
});

function marketingToProduct(id: MarketingPlanId): ProductPlanId {
  return id === "clinica" ? "operacao" : id;
}

function PlanoPage() {
  const { need } = Route.useSearch();
  const { plan: current, planLabel } = useWorkspacePlan();
  const suggested = suggestedPlanForNeed(need, current);
  const reason = upgradeNeedCopy(need);

  return (
    <SettingsLayout
      title="Planos"
      description={`Você está no ${planLabel}. Escolha um plano acima para liberar mais canais, pessoas ou redes.`}
    >
      {reason ? (
        <p style={{ fontSize: 14, marginBottom: 20, maxWidth: 640 }}>{reason}</p>
      ) : null}

      <div
        className="grid"
        style={{
          gap: 14,
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 260px), 1fr))",
        }}
      >
        {MARKETING_PLANS.map((plan) => {
          const productId = marketingToProduct(plan.id);
          const isCurrent = productId === current;
          const canBuy = isPlanAbove(productId, current);
          const isSuggested = suggested === productId;
          return (
            <article
              key={plan.id}
              style={{
                ...card,
                display: "flex",
                flexDirection: "column",
                gap: 12,
                borderColor: isSuggested || plan.featured ? "var(--brand-400)" : "var(--border)",
                boxShadow: isSuggested ? "0 0 0 1px var(--brand-400)" : undefined,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                }}
              >
                {plan.audience}
              </div>
              <div className="flex items-center" style={{ gap: 8 }}>
                <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>{plan.name}</h2>
                {isCurrent ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: "var(--radius-pill)",
                      background: "color-mix(in oklab, var(--brand-400) 16%, transparent)",
                      color: "var(--brand-400)",
                    }}
                  >
                    Plano atual
                  </span>
                ) : isSuggested ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: "var(--radius-pill)",
                      background: "color-mix(in oklab, var(--brand-400) 16%, transparent)",
                      color: "var(--brand-400)",
                    }}
                  >
                    Libera este recurso
                  </span>
                ) : null}
              </div>
              <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>{plan.blurb}</p>
              <div style={{ fontSize: 22, fontWeight: 600 }}>
                {formatBrl(plan.price)}
                <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-muted)" }}>
                  {plan.period}
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
                {plan.groups.map((group) => (
                  <div key={group.label}>
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        color: "var(--text-muted)",
                        marginBottom: 6,
                        textTransform: "uppercase",
                      }}
                    >
                      {group.label}
                    </div>
                    <ul
                      style={{
                        margin: 0,
                        padding: 0,
                        listStyle: "none",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      {group.items.map((item) => (
                        <li
                          key={item.text}
                          className="flex items-start"
                          style={{
                            gap: 6,
                            fontSize: 13,
                            color: item.included === false ? "var(--text-muted)" : "var(--text-primary)",
                            opacity: item.included === false ? 0.7 : 1,
                          }}
                        >
                          {item.included === false ? (
                            <Minus size={14} style={{ marginTop: 3, flexShrink: 0 }} />
                          ) : (
                            <Check size={14} style={{ marginTop: 3, flexShrink: 0, color: "var(--brand-400)" }} />
                          )}
                          <span>
                            {item.text}
                            {item.included === false ? " — não incluído" : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              {canBuy ? (
                <Link
                  to="/settings/plano/checkout"
                  search={{ plan: productId }}
                  style={{ ...buttonPrimary, textDecoration: "none", marginTop: 4 }}
                >
                  Quero este plano
                </Link>
              ) : (
                <div
                  style={{
                    ...buttonPrimary,
                    background: "var(--bg-overlay)",
                    color: "var(--text-muted)",
                    cursor: "default",
                    marginTop: 4,
                  }}
                >
                  {isCurrent ? `Seu plano · ${PRODUCT_PLAN_LABELS[current]}` : plan.name}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 16 }}>{META_FEE_NOTE}</p>
    </SettingsLayout>
  );
}
