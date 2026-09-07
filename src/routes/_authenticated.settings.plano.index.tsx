import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Check, Minus } from "lucide-react";
import { toast } from "sonner";
import { ConversationHint } from "@/features/marketing/conversation-hint";
import { ManagerOnly } from "@/components/manager-only";
import { CheckoutMetaConversion } from "@/features/settings/checkout-meta-conversion";
import { SettingsLayout, buttonPrimary, buttonSecondary, card } from "@/features/settings/settings-layout";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { createPortalSession } from "@/lib/stripe.functions";
import {
  formatBrl,
  MARKETING_PLANS,
  CONVERSATION_QUOTA_NOTE,
  META_FEE_NOTE,
  type MarketingPlanId,
} from "@/features/marketing/plans";
import {
  isPlanAbove,
  nextPlan,
  suggestedPlanForNeed,
  upgradeNeedCopy,
  UPGRADE_NEEDS,
} from "@/lib/plan-upgrade";
import type { ProductPlanId } from "@/lib/workspace-plan";
import { PRODUCT_PLAN_LABELS } from "@/lib/workspace-plan";
import {
  NEAR_CONVERSATION_LIMIT_RATIO,
  conversationUsageLabel,
  conversationUsageRatio,
} from "@/lib/conversation-quota-ui";

const searchSchema = z.object({
  need: z.enum(UPGRADE_NEEDS).optional().catch(undefined),
  ok: z
    .union([z.literal(true), z.literal("1"), z.literal("true")])
    .optional()
    .transform((value) => (value ? (true as const) : undefined))
    .catch(undefined),
  sid: z.string().max(200).optional().catch(undefined),
});

export const Route = createFileRoute("/_authenticated/settings/plano/")({
  validateSearch: zodValidator(searchSchema),
  component: () => (
    <ManagerOnly>
      <PlanoPage />
    </ManagerOnly>
  ),
});

function marketingToProduct(id: MarketingPlanId): ProductPlanId {
  return id === "clinica" ? "operacao" : id;
}

function ConversationUsageCard({
  used,
  limit,
  canUpgrade,
}: {
  used: number;
  limit: number;
  canUpgrade: boolean;
}) {
  const ratio = Math.min(1, conversationUsageRatio(used, limit));
  const barPct = Math.round(ratio * 100);

  return (
    <section
      style={{
        ...card,
        marginBottom: 20,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        maxWidth: 640,
      }}
    >
      <div>
        <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Conversas deste mês</div>
        <div style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>
          {conversationUsageLabel(used, limit)}
        </div>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
        aria-label="Conversas usadas neste mês"
        style={{
          height: 8,
          borderRadius: 99,
          background: "var(--bg-overlay)",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${barPct}%`,
            height: "100%",
            borderRadius: 99,
            background:
              ratio >= 1
                ? "#EF4444"
                : ratio >= NEAR_CONVERSATION_LIMIT_RATIO
                  ? "#F59E0B"
                  : "var(--brand-400)",
          }}
        />
      </div>
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>{CONVERSATION_QUOTA_NOTE}</p>
      {canUpgrade ? (
        <Link
          to="/settings/plano"
          search={{ need: "conversations" }}
          style={{ ...buttonPrimary, textDecoration: "none", alignSelf: "flex-start" }}
        >
          Ver plano seguinte
        </Link>
      ) : null}
    </section>
  );
}

function PlanoPage() {
  const { need, ok, sid } = Route.useSearch();
  const { plan: current, planLabel, data } = useWorkspacePlan();
  const unpaid = data?.paid === false;
  const suggested = suggestedPlanForNeed(need, current);
  const reason = upgradeNeedCopy(need);
  const conv = unpaid ? null : data?.conversations;
  const canUpgrade = !unpaid && nextPlan(current) !== null;
  const openPortal = useServerFn(createPortalSession);
  const [portalBusy, setPortalBusy] = React.useState(false);

  React.useEffect(() => {
    if (ok) toast.success("Assinatura atualizada.");
  }, [ok]);

  const manageSubscription = async () => {
    setPortalBusy(true);
    try {
      const { url } = await openPortal();
      window.location.href = url;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o portal.");
      setPortalBusy(false);
    }
  };

  return (
    <SettingsLayout
      title="Planos"
      description={
        unpaid
          ? "Assine um plano para configurar o workspace. Sem pagamento você não entra no sistema."
          : `Você está no ${planLabel}. Escolha um plano acima para liberar mais canais, pessoas ou redes.`
      }
    >
      {ok ? <CheckoutMetaConversion sid={sid} plan={current} /> : null}
      {data?.hasStripeCustomer && !unpaid ? (
        <div style={{ marginBottom: 20 }}>
          <button
            type="button"
            style={buttonSecondary}
            disabled={portalBusy}
            onClick={() => void manageSubscription()}
          >
            {portalBusy ? "Abrindo…" : "Gerenciar assinatura"}
          </button>
        </div>
      ) : null}
      {conv ? (
        <ConversationUsageCard
          used={conv.used}
          limit={conv.limit}
          canUpgrade={canUpgrade}
        />
      ) : null}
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
          const isCurrent = !unpaid && productId === current;
          const canBuy = unpaid || isPlanAbove(productId, current);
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
                            {item.hint ? <ConversationHint text={item.hint} /> : null}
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
