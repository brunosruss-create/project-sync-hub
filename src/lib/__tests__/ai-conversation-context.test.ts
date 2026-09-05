import { describe, expect, it } from "vitest";
import {
  AI_LIVE_HISTORY_MAX,
  AI_LIVE_MESSAGE_CHARS,
  rowsToLiveHistory,
} from "@/lib/ai-conversation-context";

describe("rowsToLiveHistory", () => {
  it("tira a mensagem atual e mantém o fio curto", () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({
      direction: i % 2 === 0 ? "inbound" : "outbound",
      content: `msg ${i}`,
    }));
    const live = rowsToLiveHistory(rows);
    expect(live).toHaveLength(AI_LIVE_HISTORY_MAX);
    expect(live[0]?.content).toBe("msg 19");
    expect(live.at(-1)?.content).toBe("msg 38");
    expect(live.some((t) => t.content === "msg 39")).toBe(false);
  });

  it("corta texto longo e marca foto", () => {
    const live = rowsToLiveHistory([
      { direction: "inbound", content: "x".repeat(800), message_type: "text" },
      { direction: "outbound", content: "ok", message_type: "image" },
      { direction: "inbound", content: "e essa?", message_type: "text" },
    ]);
    expect(live).toHaveLength(2);
    expect(live[0]?.content).toHaveLength(AI_LIVE_MESSAGE_CHARS);
    expect(live[1]?.content).toMatch(/já enviou uma foto/);
  });

  it("ignora nota vazia e não vaza conteúdo interno vazio", () => {
    expect(rowsToLiveHistory([{ direction: "inbound", content: "   " }])).toEqual([]);
  });
});
