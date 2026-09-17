import { describe, expect, it } from "vitest";
import {
  classifyBroadcastWorkspace,
  collectRecipientTags,
  isApprovedMetaTemplateStatus,
  isWhatsAppCloudBroadcastContact,
  evolutionChannelLabel,
  mapWhatsAppCloudRecipients,
  normalizeContactTags,
} from "@/lib/broadcast-logic";
import {
  allVisibleSelected,
  deselectAllVisible,
  pruneSelectionToVisible,
  selectAllVisible,
  toggleRecipientId,
} from "@/features/broadcast/broadcast-selection";

describe("classifyBroadcastWorkspace", () => {
  const officialWa = {
    id: "1",
    platform: "whatsapp",
    account_id: "acc-wa",
    username: "+5511993597968",
    display_name: "ChatZen",
    status: "connected",
  };
  const officialIg = {
    id: "2",
    platform: "instagram",
    account_id: "acc-ig",
    username: "loja",
    display_name: "Loja",
    status: "connected",
  };

  it("oficial sozinho pode enviar", () => {
    const state = classifyBroadcastWorkspace({
      officialChannels: [officialWa],
      evolutionConnected: false,
    });
    expect(state.canSend).toBe(true);
    expect(state.evolutionOnly).toBe(false);
    expect(state.hasOfficialWhatsapp).toBe(true);
  });

  it("só QR congela (evolutionOnly, sem canSend)", () => {
    const state = classifyBroadcastWorkspace({
      officialChannels: [],
      evolutionConnected: true,
      evolutionPhone: "5511993205493",
      evolutionProfileName: "Cauê",
    });
    expect(state.canSend).toBe(false);
    expect(state.evolutionOnly).toBe(true);
    expect(evolutionChannelLabel(state.evolutionDisplay)).toContain("5511993205493");
  });

  it("QR + IG: envia pelo Instagram, QR não é canal de massa", () => {
    const state = classifyBroadcastWorkspace({
      officialChannels: [officialIg],
      evolutionConnected: true,
      evolutionPhone: "5511",
    });
    expect(state.canSend).toBe(true);
    expect(state.evolutionOnly).toBe(true);
    expect(state.hasOfficialWhatsapp).toBe(false);
  });

  it("QR + Oficial WA: envia só pelo Oficial", () => {
    const state = classifyBroadcastWorkspace({
      officialChannels: [officialWa],
      evolutionConnected: true,
    });
    expect(state.canSend).toBe(true);
    expect(state.hasOfficialWhatsapp).toBe(true);
    expect(state.evolutionOnly).toBe(false);
  });
});

describe("filtro de destinatários WhatsApp", () => {
  it("WhatsApp com telefone entra; redes sociais não", () => {
    expect(isWhatsAppCloudBroadcastContact({ channel: "whatsapp_cloud", phone: "+5511" })).toBe(true);
    expect(isWhatsAppCloudBroadcastContact({ channel: "whatsapp_evolution", phone: "+5511" })).toBe(
      true,
    );
    expect(isWhatsAppCloudBroadcastContact({ channel: null, phone: "+5511" })).toBe(true);
    expect(isWhatsAppCloudBroadcastContact({ channel: "instagram", phone: "+5511" })).toBe(false);
    expect(isWhatsAppCloudBroadcastContact({ channel: "whatsapp_cloud", phone: "" })).toBe(false);
  });

  it("map inclui QR/evolution, ignora IG e busca por nome", () => {
    const rows = mapWhatsAppCloudRecipients(
      [
        { id: "a", name: "Ana", phone: "5511", channel: "whatsapp_cloud", tags: ["vip"] },
        { id: "b", name: "Bruno", phone: "5522", channel: "whatsapp_evolution", tags: ["vip"] },
        { id: "c", name: "Cida", phone: "5533", channel: "instagram" },
      ],
      "bruno",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("b");
    expect(rows[0].tags).toEqual(["vip"]);
  });

  it("filtra por tag e normaliza espaços", () => {
    const rows = mapWhatsAppCloudRecipients(
      [
        { id: "a", name: "Ana", phone: "5511", channel: "whatsapp_cloud", tags: [" VIP "] },
        { id: "b", name: "Bruno", phone: "5522", channel: "whatsapp_cloud", tags: ["outro"] },
      ],
      undefined,
      "VIP",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe("a");
  });
});

describe("tags de contato", () => {
  it("normaliza array e JSON em string", () => {
    expect(normalizeContactTags(["vip", ""])).toEqual(["vip"]);
    expect(normalizeContactTags('["a","b"]')).toEqual(["a", "b"]);
    expect(normalizeContactTags(null)).toEqual([]);
  });

  it("agrega tags únicas da lista", () => {
    expect(
      collectRecipientTags([
        { tags: ["b", "a"] },
        { tags: ["a", "c"] },
      ]),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("selecionar todos", () => {
  const visible = ["1", "2", "3"];

  it("marca e desmarca só os visíveis", () => {
    let sel = new Set(["9"]);
    sel = selectAllVisible(sel, visible);
    expect([...sel].sort()).toEqual(["1", "2", "3", "9"]);
    expect(allVisibleSelected(sel, visible)).toBe(true);
    sel = deselectAllVisible(sel, visible);
    expect([...sel]).toEqual(["9"]);
  });

  it("prune corta quem saiu do filtro", () => {
    expect([...pruneSelectionToVisible(["1", "2", "9"], ["1", "3"])]).toEqual(["1"]);
  });

  it("toggle liga e desliga", () => {
    const once = toggleRecipientId([], "1");
    expect(once.has("1")).toBe(true);
    expect(toggleRecipientId(once, "1").has("1")).toBe(false);
  });
});

describe("template aprovado", () => {
  it("APPROVED e vazio passam; REJECTED não", () => {
    expect(isApprovedMetaTemplateStatus("APPROVED")).toBe(true);
    expect(isApprovedMetaTemplateStatus(null)).toBe(true);
    expect(isApprovedMetaTemplateStatus("REJECTED")).toBe(false);
  });
});
