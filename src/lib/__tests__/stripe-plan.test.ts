import { describe, expect, it } from "vitest";
import {
  hasPaidEntitlement,
  planFromPriceId,
  priceIdForPlan,
  stripeCatalogReady,
  UNPAID_CAPABILITIES,
} from "@/lib/stripe-plan";
import { maskSecret } from "@/lib/stripe-settings.server";

const env = {
  STRIPE_SECRET_KEY: "sk_test_x",
  STRIPE_PRICE_COMECAR: "price_comecar",
  STRIPE_PRICE_RECEPCAO: "price_recepcao",
  STRIPE_PRICE_OPERACAO: "price_operacao",
};

describe("stripe-plan", () => {
  it("mapeia price id ↔ plano", () => {
    expect(priceIdForPlan("recepcao", env)).toBe("price_recepcao");
    expect(planFromPriceId("price_operacao", env)).toBe("operacao");
    expect(planFromPriceId("price_outro", env)).toBeNull();
  });

  it("legado sem status continua com entitlement", () => {
    expect(hasPaidEntitlement(null)).toBe(true);
    expect(hasPaidEntitlement("")).toBe(true);
    expect(hasPaidEntitlement("comped")).toBe(true);
    expect(hasPaidEntitlement("active")).toBe(true);
    expect(hasPaidEntitlement("canceled")).toBe(false);
    expect(hasPaidEntitlement("unpaid")).toBe(false);
    expect(hasPaidEntitlement("incomplete")).toBe(false);
  });

  it("catálogo só fica pronto com chave e os 3 prices", () => {
    expect(stripeCatalogReady(env)).toBe(true);
    expect(stripeCatalogReady({ ...env, STRIPE_SECRET_KEY: "" })).toBe(false);
    expect(UNPAID_CAPABILITIES.chat_whatsapp_cloud).toBe(false);
    expect(UNPAID_CAPABILITIES.chat_instagram).toBe(false);
  });
});

describe("stripe-settings", () => {
  it("mascara segredo sem devolver o valor", () => {
    expect(maskSecret("")).toBeNull();
    expect(maskSecret("whsec_abc123xyz")).toBe("••••3xyz");
  });
});
