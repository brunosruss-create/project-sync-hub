import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("@/integrations/supabase/client.server", () => {
  const rows = [
    { key: "gemini_api_key", value: "x" },
    { key: "gemini_model", value: "m" },
    { key: "ai_base_prompt", value: "BASE" },
    { key: "gemini_temperature", value: "0.4" },
    { key: "gemini_max_tokens", value: "500" },
  ];
  const chain: any = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    gte: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: null }),
    single: async () => ({ data: null }),
    insert: async () => ({ error: null }),
    update: () => chain,
    then: (r: any) => r({ data: rows, error: null }),
  };
  return { supabaseAdmin: { from: () => chain } };
});

import { runAiResponse } from "@/lib/ai-respond.server";
import { twoProsFixture } from "@/lib/ai-eval/fixture";
import { readFileSync } from "node:fs";

const sql = readFileSync("supabase/manual/20261203040000_ai_handoff_mode.sql", "utf8");
const segPrompt = sql.split("$p$")[1];

let lastPrompt = "";
function mockGemini(reply: string) {
  globalThis.fetch = vi.fn(async (_url: any, init: any) => {
    lastPrompt = JSON.parse(init.body).systemInstruction.parts[0].text;
    return new Response(
      JSON.stringify({
        candidates: [{ content: { parts: [{ text: reply }] } }],
        usageMetadata: {},
      }),
      { status: 200 },
    );
  }) as any;
}

function fixture() {
  const f: any = twoProsFixture(
    {
      id: "seg",
      name: "Tapeçaria Automotiva",
      segment_prompt: segPrompt,
      default_transfer_keywords: ["humano"],
      default_required_fields: ["modelo", "ano", "servico_tapecaria"],
    } as any,
    "Revestimento completo",
  );
  f.profile.ai_handoff_mode = "collect";
  f.profile.ai_transfer_after_messages = 4;
  f.profile.sales_enabled = true;
  f.profile.sales_schedule_mode = "after_payment";
  f.profile.ai_required_fields = null;
  return f;
}

describe("fluxo IA tapeçaria", () => {
  beforeEach(() => {
    lastPrompt = "";
  });
  it("pergunta normal segue conversa, prompt tem modo coleta e proíbe agendar", async () => {
    mockGemini("Show! Qual é o modelo e o ano do carro?");
    const r = await runAiResponse({
      workspace_owner_id: "w",
      message: "quero reformar os bancos",
      conversation_history: [],
      preview: true,
      evalFixture: fixture(),
    } as any);
    expect(r.action).toBe("send_message");
    expect(lastPrompt).toContain("MODO COLETA");
    expect(lastPrompt).toContain("O QUE UMA TAPEÇARIA AUTOMOTIVA FAZ");
    expect(lastPrompt).toContain("SÓ É COMBINADO DEPOIS DO PAGAMENTO");
    expect(lastPrompt).not.toContain("APPOINTMENT_JSON:{");
  });
  it("marcador HANDOFF vira transferência com nota e texto limpo", async () => {
    mockGemini(
      'Perfeito, já anotei tudo! Um atendente continua com você por aqui.\nHANDOFF_JSON:{"summary":"Palio 2012, bancos dianteiros em couro sintético preto, mandou foto"}',
    );
    const r: any = await runAiResponse({
      workspace_owner_id: "w",
      message: "é um palio 2012, só os da frente",
      conversation_history: [],
      preview: true,
      evalFixture: fixture(),
    } as any);
    expect(r.action).toBe("transfer_to_human");
    expect(r.response).toBe("Perfeito, já anotei tudo! Um atendente continua com você por aqui.");
    expect(r.handoff_note).toContain("Palio 2012");
  });
  it("modo desligado: nada muda", async () => {
    mockGemini("Qual o modelo do carro?");
    const f = fixture();
    f.profile.ai_handoff_mode = "off";
    f.profile.sales_enabled = false;
    const r = await runAiResponse({
      workspace_owner_id: "w",
      message: "oi",
      conversation_history: [],
      preview: true,
      evalFixture: f,
    } as any);
    expect(r.action).toBe("send_message");
    expect(lastPrompt).not.toContain("MODO COLETA");
    expect(lastPrompt).not.toContain("SÓ É COMBINADO DEPOIS DO PAGAMENTO");
  });
  it("modo desligado + categoria sob medida: prompt fala por categoria e HANDOFF transfere", async () => {
    mockGemini(
      'Entendi! Vou montar o orçamento do teto, só um instante.\nHANDOFF_JSON:{"summary":"Gol 2015, teto caído"}',
    );
    const f = fixture();
    f.profile.ai_handoff_mode = "off";
    f.serviceCategories = [
      { id: "c1", name: "Teto", scope: "forro de teto caído ou manchado", unlisted_policy: "quote" },
    ];
    const r: any = await runAiResponse({
      workspace_owner_id: "w",
      message: "o teto do meu gol caiu",
      conversation_history: [],
      preview: true,
      evalFixture: f,
    } as any);
    expect(lastPrompt).toContain("CATEGORIAS DE SERVIÇO");
    expect(lastPrompt).toContain("- Teto [SOB MEDIDA]");
    expect(r.action).toBe("transfer_to_human");
    expect(r.response).toBe("Entendi! Vou montar o orçamento do teto, só um instante.");
    expect(r.handoff_note).toContain("teto caído");
  });
});
