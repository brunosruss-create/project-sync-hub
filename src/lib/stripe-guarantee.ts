/** Garantia da primeira mensalidade: 7 dias a partir do primeiro pagamento. */

export const GUARANTEE_MS = 7 * 24 * 60 * 60 * 1000;

export type CancelIntent = "refund_now" | "at_period_end";

export function guaranteeAnchorMs(
  firstPaidAt: string | null | undefined,
  subscriptionCreatedUnix?: number | null,
): number | null {
  if (firstPaidAt) {
    const t = Date.parse(firstPaidAt);
    if (Number.isFinite(t)) return t;
  }
  if (subscriptionCreatedUnix && subscriptionCreatedUnix > 0) {
    return subscriptionCreatedUnix * 1000;
  }
  return null;
}

export function isWithinGuaranteeWindow(
  anchorMs: number | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (anchorMs == null || !Number.isFinite(anchorMs)) return false;
  return nowMs - anchorMs < GUARANTEE_MS && nowMs >= anchorMs;
}

export function guaranteeEndsAtIso(anchorMs: number): string {
  return new Date(anchorMs + GUARANTEE_MS).toISOString();
}

export function resolveCancelIntent(
  anchorMs: number | null | undefined,
  nowMs = Date.now(),
): CancelIntent {
  return isWithinGuaranteeWindow(anchorMs, nowMs) ? "refund_now" : "at_period_end";
}

export function canCancelStripeSubscription(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing" || status === "past_due";
}
