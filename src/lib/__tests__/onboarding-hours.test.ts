import { describe, expect, it } from "vitest";
import {
  copyBusinessHoursToAi,
  defaultBusinessHours,
  isAlwaysOpenAi,
  alwaysOpenAiHours,
} from "@/features/onboarding/onboarding-hours";

describe("onboarding hours helpers", () => {
  it("copia o horário da loja para o formato da IA (chaves longas + enabled)", () => {
    const shop = defaultBusinessHours();
    shop.sat = { active: false, start: "08:00", end: "18:00" };
    const ai = copyBusinessHoursToAi(shop);
    expect(ai.monday).toEqual({ enabled: true, start: "08:00", end: "18:00" });
    expect(ai.sunday).toEqual({ enabled: false, start: "08:00", end: "18:00" });
    expect(ai.saturday.enabled).toBe(false);
    expect(isAlwaysOpenAi(ai)).toBe(false);
  });

  it("reconhece 24/7 da IA", () => {
    expect(isAlwaysOpenAi(alwaysOpenAiHours())).toBe(true);
  });
});
