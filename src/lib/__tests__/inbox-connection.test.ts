import { describe, expect, it } from "vitest";
import { isMessagingInboxReady } from "@/lib/inbox-connection";

describe("isMessagingInboxReady", () => {
  it("liga com Evolution QR conectado", () => {
    expect(isMessagingInboxReady({ evolutionStatus: "connected", zernioAccounts: [] })).toBe(true);
  });

  it("liga com WhatsApp Oficial conectado mesmo sem QR", () => {
    expect(
      isMessagingInboxReady({
        evolutionStatus: "disconnected",
        zernioAccounts: [{ platform: "whatsapp", status: "connected" }],
      }),
    ).toBe(true);
  });

  it("liga com Instagram ou Messenger", () => {
    expect(
      isMessagingInboxReady({
        zernioAccounts: [{ platform: "instagram", status: "connected" }],
      }),
    ).toBe(true);
    expect(
      isMessagingInboxReady({
        zernioAccounts: [{ platform: "facebook", status: "connected" }],
      }),
    ).toBe(true);
  });

  it("não liga se só existir linha desconectada", () => {
    expect(isMessagingInboxReady({ evolutionStatus: "disconnected", zernioAccounts: [] })).toBe(
      false,
    );
    expect(
      isMessagingInboxReady({
        evolutionStatus: "pending",
        zernioAccounts: [{ platform: "whatsapp", status: "disconnected" }],
      }),
    ).toBe(false);
  });
});
