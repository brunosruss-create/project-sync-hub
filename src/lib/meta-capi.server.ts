import { hashEmailForMeta } from "@/lib/meta-ads-hash";
import { conversionCustomData, conversionEventId, type MetaStandardEvent } from "@/lib/meta-ads";
import type { BillingCurrency } from "@/lib/billing-pricing";
import { loadMetaAdsConfig } from "@/lib/meta-ads-settings.server";
import type { ProductPlanId } from "@/lib/workspace-plan";

const GRAPH_VERSION = "v21.0";

export type CapiUserContext = {
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
  sourceUrl?: string | null;
};

export type CapiEventInput = {
  name: MetaStandardEvent;
  eventId: string;
  customData?: Record<string, unknown>;
  sourceUrl?: string;
};

export function clientIpFromHeaders(headers: Headers): string | undefined {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || headers.get("cf-connecting-ip")?.trim() || undefined;
}

function userDataPayload(user: CapiUserContext | undefined) {
  const em = hashEmailForMeta(user?.email);
  const payload: Record<string, unknown> = {};
  if (em) payload.em = [em];
  if (user?.fbp?.trim()) payload.fbp = user.fbp.trim();
  if (user?.fbc?.trim()) payload.fbc = user.fbc.trim();
  if (user?.clientIp?.trim()) payload.client_ip_address = user.clientIp.trim();
  if (user?.userAgent?.trim()) payload.client_user_agent = user.userAgent.trim();
  return payload;
}

export function buildCapiPayload(
  events: CapiEventInput[],
  user: CapiUserContext | undefined,
  testEventCode?: string,
): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  const fallbackUrl = user?.sourceUrl?.trim() || undefined;
  const body: Record<string, unknown> = {
    data: events.map((event) => {
      const sourceUrl = event.sourceUrl?.trim() || fallbackUrl;
      const row: Record<string, unknown> = {
        event_name: event.name,
        event_time: now,
        event_id: event.eventId,
        action_source: "website",
        user_data: userDataPayload(user),
      };
      if (sourceUrl) row.event_source_url = sourceUrl;
      if (event.customData && Object.keys(event.customData).length > 0) {
        row.custom_data = event.customData;
      }
      return row;
    }),
  };
  const test = testEventCode?.trim();
  if (test) body.test_event_code = test;
  return body;
}

export async function sendMetaCapiEvents(opts: {
  events: CapiEventInput[];
  user?: CapiUserContext;
}): Promise<{ sent: boolean }> {
  if (opts.events.length === 0) return { sent: false };
  const cfg = await loadMetaAdsConfig();
  if (!cfg.META_PIXEL_ID || !cfg.META_CAPI_ACCESS_TOKEN) return { sent: false };

  const body = buildCapiPayload(opts.events, opts.user, cfg.META_CAPI_TEST_EVENT_CODE);
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(cfg.META_PIXEL_ID)}/events?access_token=${encodeURIComponent(cfg.META_CAPI_ACCESS_TOKEN)}`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn("[meta capi]", res.status, text.slice(0, 300));
      return { sent: false };
    }
    return { sent: true };
  } catch (e) {
    console.warn("[meta capi]", e instanceof Error ? e.message : "falha de rede");
    return { sent: false };
  }
}

export async function sendMetaPurchaseFromStripe(opts: {
  eventBase: string;
  plan: ProductPlanId;
  currency?: BillingCurrency;
  email?: string | null;
  sourceUrl: string;
  events?: Array<"Purchase" | "Subscribe">;
}): Promise<void> {
  const custom = conversionCustomData(opts.plan, opts.currency);
  const names = opts.events ?? ["Purchase", "Subscribe"];
  await sendMetaCapiEvents({
    events: names.map((name) => ({
      name,
      eventId: conversionEventId(opts.eventBase, name),
      customData: custom,
    })),
    user: { email: opts.email, sourceUrl: opts.sourceUrl },
  });
}
