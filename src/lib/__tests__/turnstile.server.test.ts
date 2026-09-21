import { describe, it, expect, vi, afterEach } from "vitest";
import {
  assertTurnstileForPublicAuth,
  isTurnstileEnforced,
  isTurnstileMisconfigured,
  TURNSTILE_MSG_NOT_CONFIGURED,
  TURNSTILE_MSG_VERIFY_FAIL,
  verifyTurnstileToken,
} from "@/lib/turnstile.server";

const envOff = { VITE_TURNSTILE: "false" };
const envFull = {
  VITE_TURNSTILE_SITE_KEY: "site_test",
  TURNSTILE_SECRET_KEY: "secret_test",
};
const envMisconfigured = { VITE_TURNSTILE_SITE_KEY: "site_test" };

describe("isTurnstileEnforced", () => {
  it("desligado sem secret", () => {
    expect(isTurnstileEnforced({})).toBe(false);
    expect(isTurnstileEnforced(envMisconfigured)).toBe(false);
  });

  it("ligado com secret", () => {
    expect(isTurnstileEnforced(envFull)).toBe(true);
    expect(isTurnstileEnforced({ ...envFull, VITE_TURNSTILE: "false" })).toBe(false);
  });
});

describe("isTurnstileMisconfigured", () => {
  it("site key sem secret", () => {
    expect(isTurnstileMisconfigured(envMisconfigured)).toBe(true);
    expect(isTurnstileMisconfigured(envFull)).toBe(false);
  });
});

describe("verifyTurnstileToken", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("aceita success do siteverify", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    await verifyTurnstileToken("tok", {
      fetchImpl,
      secret: "secret_test",
      remoteIp: "1.2.3.4",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("rejeita falha do siteverify", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: false }),
    });
    await expect(
      verifyTurnstileToken("tok", { fetchImpl, secret: "secret_test" }),
    ).rejects.toThrow(TURNSTILE_MSG_VERIFY_FAIL);
  });

  it("sem secret no verify isolado não chama fetch", async () => {
    const fetchImpl = vi.fn();
    await verifyTurnstileToken("tok", { fetchImpl, secret: "" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("assertTurnstileForPublicAuth", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("não exige token quando turnstile desligado", async () => {
    await assertTurnstileForPublicAuth(undefined, envOff);
    await assertTurnstileForPublicAuth(undefined, {});
  });

  it("misconfigured lança erro claro", async () => {
    await expect(assertTurnstileForPublicAuth("tok", envMisconfigured)).rejects.toThrow(
      TURNSTILE_MSG_NOT_CONFIGURED,
    );
  });

  it("exige token quando enforced", async () => {
    await expect(assertTurnstileForPublicAuth("", envFull)).rejects.toThrow(
      TURNSTILE_MSG_VERIFY_FAIL,
    );
  });
});
