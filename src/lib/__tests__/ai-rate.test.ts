import { describe, it, expect, vi, beforeEach } from "vitest";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc },
}));

import { tryConsumeAiRate } from "@/lib/ai-rate.server";

describe("tryConsumeAiRate", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("os 25 primeiros na janela passam; o 26º bloqueia", async () => {
    const owner = "00000000-0000-0000-0000-000000000001";
    let n = 0;
    rpc.mockImplementation(async () => {
      n += 1;
      return { data: n <= 25, error: null };
    });

    for (let i = 0; i < 25; i++) {
      expect(await tryConsumeAiRate(owner, 25)).toBe(true);
    }
    expect(await tryConsumeAiRate(owner, 25)).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(26);
  });

  it("RPC fora do ar: fail open (não rate-limita)", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "db down" } });
    expect(await tryConsumeAiRate("00000000-0000-0000-0000-000000000002")).toBe(true);
  });
});
