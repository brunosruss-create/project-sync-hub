import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/zernio-publishing.server", () => ({
  zernioPublishing: { disconnectAccount: vi.fn() },
}));
vi.mock("@/lib/zernio.server", () => ({
  zernio: { deleteAccount: vi.fn() },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: () => ({}) },
}));

import {
  accountIdsInUse,
  isZernioGoneError,
  isConnectPending,
  CONNECT_GRACE_MS,
} from "@/lib/zernio-account-sync.server";

describe("accountIdsInUse", () => {
  it("ignora account_id leftover de linha desconectada", () => {
    const ids = accountIdsInUse(
      [
        { account_id: "wa", status: "connected" },
        { account_id: "fb", status: "disconnected" },
      ],
      [
        { account_id: "ig", status: "connected" },
        { account_id: "tt", status: "disconnected" },
      ],
    );
    expect([...ids].sort()).toEqual(["ig", "wa"]);
  });

  it("não conta id vazio", () => {
    const ids = accountIdsInUse(
      [{ account_id: "", status: "connected" }],
      [{ account_id: null, status: "connected" }],
    );
    expect(ids.size).toBe(0);
  });
});

describe("isZernioGoneError", () => {
  it("trata 404 e already deleted como sucesso", () => {
    expect(isZernioGoneError(new Error("Zernio 404"))).toBe(true);
    expect(isZernioGoneError(new Error("Account not found"))).toBe(true);
    expect(isZernioGoneError(new Error("already disconnected"))).toBe(true);
  });

  it("não engole falha de verdade", () => {
    expect(isZernioGoneError(new Error("Zernio 500"))).toBe(false);
    expect(isZernioGoneError(new Error("Forbidden"))).toBe(false);
  });
});

describe("isConnectPending", () => {
  const now = 1_000_000_000_000;
  it("true dentro da janela de graça", () => {
    expect(isConnectPending(new Date(now - 60_000).toISOString(), now)).toBe(true);
    expect(isConnectPending(now - (CONNECT_GRACE_MS - 1), now)).toBe(true);
  });
  it("false fora da janela ou sem carimbo", () => {
    expect(isConnectPending(now - (CONNECT_GRACE_MS + 1), now)).toBe(false);
    expect(isConnectPending(null, now)).toBe(false);
    expect(isConnectPending(undefined, now)).toBe(false);
    expect(isConnectPending("data-invalida", now)).toBe(false);
  });
});
