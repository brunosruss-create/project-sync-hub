import { describe, expect, it } from "vitest";
import { normalizeChatzenSalesWhatsApp, whatsAppMeHref } from "@/lib/chatzen-sales-whatsapp";

describe("chatzen sales whatsapp", () => {
  it("normaliza para E.164", () => {
    expect(normalizeChatzenSalesWhatsApp("11 99359-7968")).toBe("+5511993597968");
    expect(normalizeChatzenSalesWhatsApp("+351 912 345 678")).toBe("+351912345678");
  });

  it("monta wa.me com texto opcional", () => {
    expect(whatsAppMeHref("+5511993597968")).toBe("https://wa.me/5511993597968");
    expect(whatsAppMeHref("+5511993597968", "Olá")).toBe(
      "https://wa.me/5511993597968?text=Ol%C3%A1",
    );
  });
});
