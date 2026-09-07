import { describe, expect, it } from "vitest";
import {
  capabilitiesForActor,
  channelGroupsForPlan,
  FULL_WORKSPACE_CAPABILITIES,
  inboxChannelGroup,
  matchesConversationScope,
} from "@/lib/workspace-capabilities";
import { capabilitiesForPlan } from "@/lib/workspace-plan";

describe("inboxChannelGroup", () => {
  it("agrupa QR, Cloud e legado como WhatsApp", () => {
    expect(inboxChannelGroup("whatsapp_evolution")).toBe("whatsapp");
    expect(inboxChannelGroup("whatsapp_cloud")).toBe("whatsapp");
    expect(inboxChannelGroup(null)).toBe("whatsapp");
  });

  it("separa Instagram e Messenger", () => {
    expect(inboxChannelGroup("instagram")).toBe("instagram");
    expect(inboxChannelGroup("facebook")).toBe("messenger");
  });
});

describe("capabilitiesForActor", () => {
  it("Super Admin recebe tudo, mesmo no Começar", () => {
    const comecar = capabilitiesForPlan("comecar");
    expect(comecar.chat_instagram).toBe(false);
    const caps = capabilitiesForActor(true, comecar);
    expect(caps).toEqual(FULL_WORKSPACE_CAPABILITIES);
    expect(Object.values(caps).every(Boolean)).toBe(true);
  });

  it("cliente comum continua no plano", () => {
    const comecar = capabilitiesForPlan("comecar");
    expect(capabilitiesForActor(false, comecar)).toEqual(comecar);
  });
});

describe("channelGroupsForPlan", () => {
  it("Começar só oferece WhatsApp", () => {
    expect(channelGroupsForPlan(capabilitiesForPlan("comecar"))).toEqual(["whatsapp"]);
  });

  it("Recepção e Operação oferecem os três canais", () => {
    expect(channelGroupsForPlan(capabilitiesForPlan("recepcao"))).toEqual([
      "whatsapp",
      "instagram",
      "messenger",
    ]);
    expect(channelGroupsForPlan(capabilitiesForPlan("operacao"))).toEqual([
      "whatsapp",
      "instagram",
      "messenger",
    ]);
  });

  it("super admin vê os três mesmo no Começar", () => {
    expect(channelGroupsForPlan(capabilitiesForPlan("comecar"), true)).toEqual([
      "whatsapp",
      "instagram",
      "messenger",
    ]);
  });
});

describe("matchesConversationScope", () => {
  it("esconde resolvido nas abas ativas", () => {
    expect(matchesConversationScope("resolved", "all")).toBe(false);
    expect(matchesConversationScope("resolved", "mine")).toBe(false);
    expect(matchesConversationScope("waiting", "all")).toBe(true);
  });

  it("a aba Resolvidos mostra só resolvido", () => {
    expect(matchesConversationScope("resolved", "resolved")).toBe(true);
    expect(matchesConversationScope("waiting", "resolved")).toBe(false);
    expect(matchesConversationScope("in_progress", "resolved")).toBe(false);
  });
});
