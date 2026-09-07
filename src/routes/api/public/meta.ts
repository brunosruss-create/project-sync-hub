import { createFileRoute } from "@tanstack/react-router";
import { isMetaPublicEvent, parseMetaCookies } from "@/lib/meta-ads";
import { captureException } from "@/lib/sentry.server";

export const Route = createFileRoute("/api/public/meta")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as {
            eventName?: unknown;
            eventId?: unknown;
            sourceUrl?: unknown;
            customData?: unknown;
            fbp?: unknown;
            fbc?: unknown;
          };
          const eventName = typeof body.eventName === "string" ? body.eventName : "";
          const eventId = typeof body.eventId === "string" ? body.eventId.trim() : "";
          if (!isMetaPublicEvent(eventName) || eventId.length < 8 || eventId.length > 200) {
            return new Response("evento inválido", { status: 400 });
          }

          const { loadMetaAdsConfig } = await import("@/lib/meta-ads-settings.server");
          const cfg = await loadMetaAdsConfig();
          if (!cfg.META_PIXEL_ID) {
            return new Response(null, { status: 204 });
          }

          const cookies = parseMetaCookies(request.headers.get("cookie"));
          const fbp = (typeof body.fbp === "string" && body.fbp.trim()) || cookies.fbp;
          const fbc = (typeof body.fbc === "string" && body.fbc.trim()) || cookies.fbc;
          const sourceUrl = typeof body.sourceUrl === "string" ? body.sourceUrl.slice(0, 2000) : undefined;
          const customData =
            body.customData && typeof body.customData === "object" && !Array.isArray(body.customData)
              ? (body.customData as Record<string, unknown>)
              : undefined;

          const { clientIpFromHeaders, sendMetaCapiEvents } = await import("@/lib/meta-capi.server");
          await sendMetaCapiEvents({
            events: [{ name: eventName, eventId, customData, sourceUrl }],
            user: {
              fbp,
              fbc,
              clientIp: clientIpFromHeaders(request.headers),
              userAgent: request.headers.get("user-agent"),
              sourceUrl,
            },
          });
          return new Response("ok", { status: 200 });
        } catch (e) {
          captureException(e);
          return new Response("ok", { status: 200 });
        }
      },
    },
  },
});
