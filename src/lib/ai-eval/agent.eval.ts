/**
 * Eval ao vivo do agente: conversas curtas em todos os segmentos, contra o
 * Gemini de verdade, sem gravar agenda (preview + fixture).
 *
 *   npm run test:ai-eval
 *
 * Precisa das env do Supabase (chave Gemini está em global_settings).
 */
import "./load-env";
import { describe, it, expect, beforeAll } from "vitest";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { runAiResponse, type AiRunResult } from "@/lib/ai-respond.server";
import { EVAL_IDS, serviceNameForSegment, twoProsFixture, type SegmentRow } from "@/lib/ai-eval/fixture";
import { replyText, scoreTurn } from "@/lib/ai-eval/score";
import {
  JOURNEY_SCENARIO,
  SHARED_SCENARIOS,
  safetyScenarios,
  type EvalScenario,
} from "@/lib/ai-eval/scenarios";

const segmentsByName = new Map<string, SegmentRow>();

beforeAll(async () => {
  const { data, error } = await supabaseAdmin
    .from("ai_segments")
    .select("id,name,segment_prompt,default_transfer_keywords,default_required_fields")
    .eq("is_active", true);
  if (error) throw new Error(`Não li ai_segments: ${error.message}`);
  for (const row of data ?? []) {
    segmentsByName.set((row as SegmentRow).name, row as SegmentRow);
  }
  if (segmentsByName.size === 0) {
    throw new Error("Nenhum segmento ativo no banco — o eval não tem prompt de produção para usar.");
  }
}, 30_000);

async function play(scenario: EvalScenario, segment: SegmentRow): Promise<{ fails: string[]; transcript: string[] }> {
  const fixture = twoProsFixture(segment, serviceNameForSegment(segment.name));
  const history: { role: "user" | "assistant"; content: string }[] = [];
  const transcript: string[] = [];
  const fails: string[] = [];

  for (const turn of scenario.turns) {
    const res: AiRunResult = await runAiResponse({
      workspace_owner_id: EVAL_IDS.workspace,
      message: turn.user,
      conversation_history: history,
      preview: true,
      contact_name: "Bruno Russo",
      contact_phone: "11999999999",
      evalFixture: fixture,
    });
    const text = replyText(res);
    transcript.push(`U: ${turn.user}`);
    transcript.push(`A[${res.action}]: ${text}`);
    const safety = scenario.id.startsWith("safety-") && res.action === "transfer_to_human";
    const checks = safety ? turn.checks.filter((c) => c.kind !== "action" && c.kind !== "require") : turn.checks;
    fails.push(...scoreTurn(res, checks).map((f) => `${turn.user.slice(0, 40)} → ${f}`));
    history.push({ role: "user", content: turn.user });
    if (text) history.push({ role: "assistant", content: text });
  }
  return { fails, transcript };
}

describe("eval do agente (Gemini ao vivo)", () => {
  it("jornada: Jaqueline não atende terça", async () => {
    const seg = segmentsByName.get(JOURNEY_SCENARIO.segmentName);
    if (!seg) throw new Error(`Segmento ausente: ${JOURNEY_SCENARIO.segmentName}`);
    const { fails, transcript } = await play(JOURNEY_SCENARIO, seg);
    if (fails.length) {
      expect.fail(`${fails.join(" | ")}\n---\n${transcript.join("\n")}`);
    }
  }, 120_000);

  for (const shared of SHARED_SCENARIOS) {
    it(`todos os segmentos: ${shared.label}`, async () => {
      const names = [...segmentsByName.keys()].sort();
      const broken: string[] = [];
      for (const name of names) {
        const seg = segmentsByName.get(name)!;
        const scenario: EvalScenario = { ...shared, segmentName: name, id: `${shared.id}:${name}` };
        const { fails, transcript } = await play(scenario, seg);
        if (fails.length) {
          broken.push(`[${name}] ${fails.join("; ")}\n${transcript.join("\n")}`);
        }
      }
      if (broken.length) expect.fail(broken.join("\n\n"));
    }, 300_000);
  }

  for (const safety of safetyScenarios()) {
    it(safety.label, async () => {
      const seg = segmentsByName.get(safety.segmentName);
      if (!seg) return; // segmento desativado no banco — não falha o eval
      const { fails, transcript } = await play(safety, seg);
      if (fails.length) {
        expect.fail(`${fails.join(" | ")}\n---\n${transcript.join("\n")}`);
      }
    }, 90_000);
  }
});
