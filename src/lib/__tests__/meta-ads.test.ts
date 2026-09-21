import { describe, expect, it } from "vitest";
import { hashEmailForMeta, hashSha256, normalizeEmailForMeta } from "@/lib/meta-ads-hash";
import { buildCapiPayload } from "@/lib/meta-capi.server";
import { landingCheckoutHref } from "@/features/marketing/landing-meta";
import {
  conversionCustomData,
  conversionEventId,
  fbcFromFbclid,
  isLikelyPixelId,
  isMetaPublicEvent,
  marketingPlanToProductId,
  parseMetaCookies,
  PLAN_PRICE_BRL,
  shouldSendInvoicePaidConversion,
} from "@/lib/meta-ads";
import {
  ensureMetaPixel,
  resetMetaPixelConsentStateForTests,
  trackMetaPixel,
} from "@/lib/meta-pixel";

describe("meta-ads", () => {
  it("preços batem com Começar / Recepção / Operação", () => {
    expect(PLAN_PRICE_BRL).toEqual({ comecar: 197, recepcao: 297, operacao: 497 });
    expect(conversionCustomData("recepcao")).toEqual({
      value: 297,
      currency: "BRL",
      content_ids: ["recepcao"],
      content_type: "product",
      content_name: "Recepção",
    });
    expect(conversionCustomData("recepcao", "usd")).toMatchObject({
      value: 69,
      currency: "USD",
    });
  });

  it("mapeia o card Operação da landing para o id do produto", () => {
    expect(marketingPlanToProductId("clinica")).toBe("operacao");
    expect(marketingPlanToProductId("comecar")).toBe("comecar");
  });

  it("o cadastro não aceita moeda na URL — o servidor decide pelo IP", () => {
    expect(landingCheckoutHref("comecar")).toBe("/signup?plan=comecar&lang=pt");
    expect(landingCheckoutHref("clinica")).toBe("/signup?plan=operacao&lang=pt");
    expect(landingCheckoutHref("comecar", "es")).toBe("/signup?plan=comecar&lang=es");
  });

  it("só aceita eventos públicos do funil da landing", () => {
    expect(isMetaPublicEvent("PageView")).toBe(true);
    expect(isMetaPublicEvent("InitiateCheckout")).toBe(true);
    expect(isMetaPublicEvent("Purchase")).toBe(false);
    expect(isMetaPublicEvent("AddToCart")).toBe(false);
    expect(isMetaPublicEvent("Donate")).toBe(false);
  });

  it("deduplica Purchase e Subscribe com event_id distintos", () => {
    expect(conversionEventId("cs_test_1", "Purchase")).toBe("cs_test_1.Purchase");
    expect(conversionEventId("cs_test_1", "Subscribe")).toBe("cs_test_1.Subscribe");
  });

  it("renovação dispara CAPI; a primeira fatura do Checkout não", () => {
    expect(shouldSendInvoicePaidConversion("subscription_cycle")).toBe(true);
    expect(shouldSendInvoicePaidConversion("subscription_create")).toBe(false);
    expect(shouldSendInvoicePaidConversion("subscription_update")).toBe(false);
    expect(shouldSendInvoicePaidConversion(null)).toBe(false);
  });

  it("valida Pixel ID numérico", () => {
    expect(isLikelyPixelId("123456789012345")).toBe(true);
    expect(isLikelyPixelId("EAABxxxx")).toBe(false);
    expect(isLikelyPixelId("12")).toBe(false);
  });

  it("lê _fbp/_fbc e monta fbc a partir do fbclid", () => {
    expect(parseMetaCookies("a=1; _fbp=fb.1.1.abc; _fbc=fb.1.1.click")).toEqual({
      fbp: "fb.1.1.abc",
      fbc: "fb.1.1.click",
    });
    expect(fbcFromFbclid("AbC", 1700000000000)).toBe("fb.1.1700000000000.AbC");
    expect(fbcFromFbclid("")).toBeUndefined();
  });
});

describe("meta capi hash", () => {
  it("normaliza e-mail antes do SHA-256", () => {
    expect(normalizeEmailForMeta("  Ana@Chatzen.online ")).toBe("ana@chatzen.online");
    expect(hashEmailForMeta("  Ana@Chatzen.online ")).toBe(hashSha256("ana@chatzen.online"));
    expect(hashEmailForMeta("sem-arroba")).toBeUndefined();
    expect(hashEmailForMeta(null)).toBeUndefined();
  });
});

describe("meta capi payload", () => {
  it("inclui event_id, hash de e-mail e código de teste", () => {
    const body = buildCapiPayload(
      [
        {
          name: "Purchase",
          eventId: "cs_1.Purchase",
          customData: conversionCustomData("comecar"),
        },
      ],
      { email: "Dono@Clinica.com", sourceUrl: "https://www.chatzen.online/settings/plano?ok=1" },
      "TEST99",
    );
    const event = (body.data as Array<Record<string, unknown>>)[0];
    expect(event.event_name).toBe("Purchase");
    expect(event.event_id).toBe("cs_1.Purchase");
    expect(event.action_source).toBe("website");
    expect(event.event_source_url).toBe("https://www.chatzen.online/settings/plano?ok=1");
    expect((event.user_data as { em: string[] }).em[0]).toBe(hashSha256("dono@clinica.com"));
    expect((event.custom_data as { value: number; currency: string }).value).toBe(197);
    expect(body.test_event_code).toBe("TEST99");
  });
});

describe("landing CTA", () => {
  it("manda o plano certo para o signup", () => {
    expect(landingCheckoutHref("comecar")).toBe("/signup?plan=comecar&lang=pt");
    expect(landingCheckoutHref("recepcao")).toBe("/signup?plan=recepcao&lang=pt");
    expect(landingCheckoutHref("clinica")).toBe("/signup?plan=operacao&lang=pt");
  });
});

describe("pixel stub", () => {
  it("não sobe o pixel sem aceite de anúncio", () => {
    resetMetaPixelConsentStateForTests();
    const fbWindow = {} as Window & typeof globalThis;
    (globalThis as { window?: unknown }).window = fbWindow;
    (globalThis as { document?: unknown }).document = { cookie: "" };

    ensureMetaPixel("123456789012345");
    trackMetaPixel("PageView", {}, "evt-pageview-1");
    expect(fbWindow.fbq).toBeUndefined();

    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;
  });

  it("enfileira init e track no formato que o fbevents.js espera", () => {
    resetMetaPixelConsentStateForTests();
    const scripts: string[] = [];
    const fbWindow = {} as Window & typeof globalThis;
    const fakeDoc = {
      cookie: "chatzen_consent=all",
      querySelector: () => null,
      createElement: () => ({ async: false, src: "" }),
      head: { appendChild: (el: { src: string }) => scripts.push(el.src) },
    };
    (globalThis as { window?: unknown }).window = fbWindow;
    (globalThis as { document?: unknown }).document = fakeDoc;

    ensureMetaPixel("123456789012345");
    trackMetaPixel("PageView", {}, "evt-pageview-1");
    trackMetaPixel("InitiateCheckout", { value: 297, currency: "BRL" }, "evt-checkout-1");

    const fbq = fbWindow.fbq as ((...args: unknown[]) => void) & {
      queue: unknown[];
      push: unknown;
      version: string;
    };
    expect(fbq).toBeTypeOf("function");
    expect(fbq.push).toBe(fbq);
    expect(fbq.version).toBe("2.0");
    expect(fbq.queue).toEqual([
      ["init", "123456789012345"],
      ["consent", "grant"],
      ["track", "PageView", {}, { eventID: "evt-pageview-1" }],
      ["track", "InitiateCheckout", { value: 297, currency: "BRL" }, { eventID: "evt-checkout-1" }],
    ]);
    expect(scripts).toEqual(["https://connect.facebook.net/en_US/fbevents.js"]);

    delete (globalThis as { window?: unknown }).window;
    delete (globalThis as { document?: unknown }).document;
  });
});
