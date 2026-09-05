import { describe, expect, it } from "vitest";
import {
  conversationInviteCopy,
  conversationUsageRatio,
  isNearConversationLimit,
  remainingConversations,
} from "@/lib/conversation-quota-ui";

function quota(
  used: number,
  limit: number,
  exceededAt: string | null = null,
): { used: number; limit: number; exceededAt: string | null } {
  return { used, limit, exceededAt };
}

describe("conversation-quota-ui", () => {
  it("calcula a razão e o que falta", () => {
    expect(conversationUsageRatio(395, 500)).toBeCloseTo(0.79);
    expect(conversationUsageRatio(400, 500)).toBe(0.8);
    expect(conversationUsageRatio(500, 500)).toBe(1);
    expect(remainingConversations(395, 500)).toBe(105);
    expect(remainingConversations(500, 500)).toBe(0);
    expect(conversationUsageRatio(3, 0)).toBe(1);
    expect(conversationUsageRatio(0, 0)).toBe(0);
  });

  it("79% não convida; 80% convida", () => {
    expect(isNearConversationLimit(quota(395, 500))).toBe(false);
    expect(isNearConversationLimit(quota(399, 500))).toBe(false);
    expect(isNearConversationLimit(quota(400, 500))).toBe(true);
    expect(conversationInviteCopy(400, 500)).toMatch(/400 de 500/);
    expect(conversationInviteCopy(400, 500)).toMatch(/faltam 100/);
    expect(conversationInviteCopy(400, 500)).toMatch(/Suba de plano/);
  });

  it("100% com exceededAt fica no fluxo de carência, não no convite de 80%", () => {
    expect(isNearConversationLimit(quota(500, 500, "2026-09-07T12:00:00.000Z"))).toBe(false);
    expect(isNearConversationLimit(quota(620, 500, "2026-09-01T00:00:00.000Z"))).toBe(false);
    expect(isNearConversationLimit(quota(500, 500))).toBe(true);
  });
});
