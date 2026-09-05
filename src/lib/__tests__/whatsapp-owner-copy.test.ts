import { describe, expect, it } from "vitest";
import { formatWhatsAppQuality, formatWhatsAppSendLimit } from "../whatsapp-owner-copy";

describe("formatWhatsAppQuality", () => {
  it("traduz UNKNOWN e cores", () => {
    expect(formatWhatsAppQuality("UNKNOWN")).toBe("Ainda sem nota");
    expect(formatWhatsAppQuality("GREEN")).toBe("Boa");
    expect(formatWhatsAppQuality("YELLOW")).toBe("Regular");
    expect(formatWhatsAppQuality("RED")).toBe("Ruim");
  });
});

describe("formatWhatsAppSendLimit", () => {
  it("traduz TIER_250 e TIER_1K", () => {
    expect(formatWhatsAppSendLimit("TIER_250")).toBe("Até 250 conversas novas por dia");
    expect(formatWhatsAppSendLimit("TIER_1K")).toBe("Até 1.000 conversas novas por dia");
    expect(formatWhatsAppSendLimit("TIER_UNLIMITED")).toBe("Sem limite diário");
  });
});
