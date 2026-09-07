import { describe, expect, it } from "vitest";
import { describeInboxConnection, inboxEmptyCopy } from "@/lib/inbox-connection";

describe("describeInboxConnection", () => {
  it("QR ganha do Oficial e traz o número", () => {
    expect(
      describeInboxConnection({
        evolutionStatus: "connected",
        evolutionPhone: "5511999999999",
        zernioAccounts: [{ platform: "whatsapp", status: "connected", username: "outro" }],
      }),
    ).toEqual({ ready: true, kind: "qr", label: "5511999999999" });
  });

  it("Oficial quando não há QR", () => {
    expect(
      describeInboxConnection({
        evolutionStatus: "disconnected",
        zernioAccounts: [{ platform: "whatsapp", status: "connected", username: "+55 11 99999-9999" }],
      }),
    ).toEqual({ ready: true, kind: "cloud", label: "+55 11 99999-9999" });
  });
});

describe("inboxEmptyCopy", () => {
  it("não chama de desconectado enquanto carrega", () => {
    const copy = inboxEmptyCopy({
      ready: false,
      kind: "none",
      label: null,
      status: "loading",
    });
    expect(copy.title).toMatch(/Carregando/);
    expect(copy.description).not.toMatch(/Nenhum canal/);
  });

  it("explica o vazio do Oficial sem importar histórico", () => {
    const copy = inboxEmptyCopy({ ready: true, kind: "cloud", label: "5511" });
    expect(copy.title).toMatch(/5511/);
    expect(copy.description).toMatch(/não entram/);
  });

  it("QR promete as últimas conversas", () => {
    const copy = inboxEmptyCopy({ ready: true, kind: "qr", label: null });
    expect(copy.title).toBe("WhatsApp conectado");
    expect(copy.description).toMatch(/últimas conversas/);
  });
});
