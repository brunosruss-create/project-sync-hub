import { describe, it, expect, beforeEach } from "vitest";
import {
  GEMINI_SLOT_LIMIT,
  withGeminiSlot,
  resetGeminiSlotForTests,
} from "@/lib/gemini-slot";

describe("withGeminiSlot", () => {
  beforeEach(() => {
    resetGeminiSlotForTests();
  });

  it(`no máximo ${GEMINI_SLOT_LIMIT} correm juntos; o 19º espera`, async () => {
    let concurrent = 0;
    let peak = 0;
    const started: number[] = [];

    const tasks = Array.from({ length: GEMINI_SLOT_LIMIT + 1 }, (_, i) =>
      withGeminiSlot(async () => {
        started.push(i);
        concurrent++;
        peak = Math.max(peak, concurrent);
        await new Promise((r) => setTimeout(r, 30));
        concurrent--;
      }),
    );

    await Promise.all(tasks);
    expect(peak).toBe(GEMINI_SLOT_LIMIT);
    expect(started).toHaveLength(GEMINI_SLOT_LIMIT + 1);
  });
});
