import { describe, expect, it } from "vitest";
import {
  canCancelStripeSubscription,
  guaranteeAnchorMs,
  isWithinGuaranteeWindow,
  resolveCancelIntent,
} from "@/lib/stripe-guarantee";

const DAY = 24 * 60 * 60 * 1000;

describe("stripe-guarantee", () => {
  it("nos 7 dias do primeiro pagamento estorna agora", () => {
    const paid = Date.parse("2026-09-01T12:00:00.000Z");
    expect(isWithinGuaranteeWindow(paid, paid + 3 * DAY)).toBe(true);
    expect(resolveCancelIntent(paid, paid + 3 * DAY)).toBe("refund_now");
  });

  it("no 8º dia vira cancelamento no fim do ciclo, sem estorno", () => {
    const paid = Date.parse("2026-09-01T12:00:00.000Z");
    expect(isWithinGuaranteeWindow(paid, paid + 7 * DAY)).toBe(false);
    expect(resolveCancelIntent(paid, paid + 7 * DAY)).toBe("at_period_end");
  });

  it("sem data de pagamento não entra na garantia", () => {
    expect(guaranteeAnchorMs(null)).toBeNull();
    expect(isWithinGuaranteeWindow(null)).toBe(false);
    expect(resolveCancelIntent(null)).toBe("at_period_end");
  });

  it("sem first_paid_at usa a criação da assinatura Stripe", () => {
    expect(guaranteeAnchorMs(null, 1_725_000_000)).toBe(1_725_000_000_000);
  });

  it("comped e canceled não cancelam no painel", () => {
    expect(canCancelStripeSubscription("active")).toBe(true);
    expect(canCancelStripeSubscription("comped")).toBe(false);
    expect(canCancelStripeSubscription("canceled")).toBe(false);
  });
});
