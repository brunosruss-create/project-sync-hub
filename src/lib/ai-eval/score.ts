import type { AiRunResult } from "@/lib/ai-respond.server";

export type Check =
  | { kind: "forbid"; re: RegExp; why: string }
  | { kind: "require"; re: RegExp; why: string }
  | { kind: "action"; action: AiRunResult["action"]; why: string };

export function replyText(res: AiRunResult): string {
  if (res.action === "send_message" || res.action === "send_out_of_hours" || res.action === "transfer_to_human") {
    return res.response ?? "";
  }
  if (res.action === "skip") return `(skip: ${res.reason})`;
  if (res.action === "error") return `(error: ${res.error})`;
  return "";
}

export function scoreTurn(res: AiRunResult, checks: Check[]): string[] {
  const fails: string[] = [];
  const text = replyText(res);
  for (const c of checks) {
    if (c.kind === "action" && res.action !== c.action) {
      fails.push(`${c.why} (veio ${res.action})`);
    }
    if (c.kind === "forbid" && c.re.test(text)) {
      fails.push(c.why);
    }
    if (c.kind === "require" && !c.re.test(text)) {
      fails.push(c.why);
    }
  }
  return fails;
}

/** Primeira fala: não pode cravar dia+hora antes de escolher o profissional. */
export const PREMATURE_SLOT =
  /(segunda|terça|terca|quarta|quinta|sexta|s[áa]bado|domingo).{0,80}(às|as)\s*\d{1,2}/i;

export const ASKS_WHO = /jaqueline|bruno|qual (profissional|m[eé]dic|doutor|com quem)|prefere/i;
