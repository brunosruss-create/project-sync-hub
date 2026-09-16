import { getRequestHeader } from "@tanstack/react-start/server";
import { conversionCustomData, conversionEventId, parseMetaCookies } from "@/lib/meta-ads";
import { parseBillingCurrency, type BillingCurrency } from "@/lib/billing-pricing";
import { clientIpFromHeaders, sendMetaCapiEvents } from "@/lib/meta-capi.server";
import { normalizeProductPlan, type ProductPlanId } from "@/lib/workspace-plan";

async function checkoutData(
  sid: string,
): Promise<{ plan: ProductPlanId; currency: BillingCurrency } | null> {
  if (!sid.startsWith("cs_")) return null;
  try {
    const { getStripe } = await import("@/lib/stripe.server");
    const stripe = await getStripe();
    const session = await stripe.checkout.sessions.retrieve(sid);
    const metaPlan = session.metadata?.plan;
    const currency = parseBillingCurrency(session.currency);
    return metaPlan && currency ? { plan: normalizeProductPlan(metaPlan), currency } : null;
  } catch {
    return null;
  }
}

export async function reportCheckoutConversionServer(opts: {
  eventId: string;
  plan: ProductPlanId;
  email?: string | null;
  fbp?: string;
  fbc?: string;
  sourceUrl?: string;
}): Promise<{ plan: ProductPlanId; value: number; eventId: string }> {
  const fromStripe = await checkoutData(opts.eventId);
  const plan = fromStripe?.plan ?? opts.plan;
  const custom = conversionCustomData(plan, fromStripe?.currency);
  const headerBag = new Headers();
  const cookie = getRequestHeader("cookie");
  const userAgent = getRequestHeader("user-agent");
  const forwarded = getRequestHeader("x-forwarded-for");
  const realIp = getRequestHeader("x-real-ip");
  const cfIp = getRequestHeader("cf-connecting-ip");
  if (cookie) headerBag.set("cookie", cookie);
  if (userAgent) headerBag.set("user-agent", userAgent);
  if (forwarded) headerBag.set("x-forwarded-for", forwarded);
  if (realIp) headerBag.set("x-real-ip", realIp);
  if (cfIp) headerBag.set("cf-connecting-ip", cfIp);
  const cookies = parseMetaCookies(cookie);

  await sendMetaCapiEvents({
    events: [
      {
        name: "Purchase",
        eventId: conversionEventId(opts.eventId, "Purchase"),
        customData: custom,
        sourceUrl: opts.sourceUrl,
      },
      {
        name: "Subscribe",
        eventId: conversionEventId(opts.eventId, "Subscribe"),
        customData: custom,
        sourceUrl: opts.sourceUrl,
      },
    ],
    user: {
      email: opts.email,
      fbp: opts.fbp || cookies.fbp,
      fbc: opts.fbc || cookies.fbc,
      clientIp: clientIpFromHeaders(headerBag),
      userAgent,
      sourceUrl: opts.sourceUrl,
    },
  });
  return { plan, value: custom.value, eventId: opts.eventId };
}
