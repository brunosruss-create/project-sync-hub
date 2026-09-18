import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_AI_CUSTOM_QUESTIONS,
  MAX_BUSINESS_CUSTOM_FACTS,
} from "@/features/settings/workspace/workspace-types";

const ROOT = path.resolve(__dirname, "../..");
const ONBOARDING = path.join(ROOT, "lib/onboarding.functions.ts");

describe("limites de FAQ e perguntas da IA alinhados ao zod", () => {
  it("business_general_info_custom usa o mesmo max que MAX_BUSINESS_CUSTOM_FACTS", () => {
    const src = fs.readFileSync(ONBOARDING, "utf8");
    expect(src).toMatch(
      new RegExp(`business_general_info_custom:[\\s\\S]*?\\.max\\(${MAX_BUSINESS_CUSTOM_FACTS}\\)`),
    );
  });

  it("ai_custom_questions usa o mesmo max que MAX_AI_CUSTOM_QUESTIONS", () => {
    const src = fs.readFileSync(ONBOARDING, "utf8");
    expect(src).toMatch(
      new RegExp(`ai_custom_questions: z\\.array[\\s\\S]*?\\.max\\(${MAX_AI_CUSTOM_QUESTIONS}\\)`),
    );
  });
});
