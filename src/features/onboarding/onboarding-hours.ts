import type { BusinessHours } from "@/lib/onboarding.functions";

export const BUSINESS_DAY_ROWS = [
  { key: "mon", aiKey: "monday", label: "Segunda" },
  { key: "tue", aiKey: "tuesday", label: "Terça" },
  { key: "wed", aiKey: "wednesday", label: "Quarta" },
  { key: "thu", aiKey: "thursday", label: "Quinta" },
  { key: "fri", aiKey: "friday", label: "Sexta" },
  { key: "sat", aiKey: "saturday", label: "Sábado" },
  { key: "sun", aiKey: "sunday", label: "Domingo" },
] as const;

export type AiWorkingHours = Record<
  string,
  { enabled: boolean; start: string; end: string }
>;

export const TIMEZONE_OPTIONS = [
  { value: "America/Sao_Paulo", label: "Brasília / São Paulo (GMT-3)" },
  { value: "America/Fortaleza", label: "Fortaleza (GMT-3)" },
  { value: "America/Recife", label: "Recife (GMT-3)" },
  { value: "America/Belem", label: "Belém (GMT-3)" },
  { value: "America/Manaus", label: "Manaus (GMT-4)" },
  { value: "America/Cuiaba", label: "Cuiabá (GMT-4)" },
  { value: "America/Rio_Branco", label: "Rio Branco (GMT-5)" },
] as const;

export function defaultBusinessHours(): BusinessHours {
  return Object.fromEntries(
    BUSINESS_DAY_ROWS.map((d) => [
      d.key,
      { active: d.key !== "sun", start: "08:00", end: "18:00" },
    ]),
  );
}

export function defaultAiHours(): AiWorkingHours {
  return Object.fromEntries(
    BUSINESS_DAY_ROWS.map((d) => [
      d.aiKey,
      { enabled: d.key !== "sun", start: "08:00", end: "20:00" },
    ]),
  );
}

export function alwaysOpenAiHours(): AiWorkingHours {
  return Object.fromEntries(
    BUSINESS_DAY_ROWS.map((d) => [
      d.aiKey,
      { enabled: true, start: "00:00", end: "23:59" },
    ]),
  );
}

export function isAlwaysOpenAi(hours: AiWorkingHours): boolean {
  return BUSINESS_DAY_ROWS.every((d) => {
    const cfg = hours[d.aiKey];
    return cfg?.enabled === true && cfg.start === "00:00" && cfg.end === "23:59";
  });
}

export function copyBusinessHoursToAi(hours: BusinessHours): AiWorkingHours {
  return Object.fromEntries(
    BUSINESS_DAY_ROWS.map((d) => {
      const src = hours[d.key];
      return [
        d.aiKey,
        {
          enabled: src?.active ?? false,
          start: src?.start ?? "08:00",
          end: src?.end === "00:00" ? "23:59" : (src?.end ?? "18:00"),
        },
      ];
    }),
  );
}

export function mergeBusinessHours(
  incoming: BusinessHours | null | undefined,
  fallback: BusinessHours,
): BusinessHours {
  if (!incoming || typeof incoming !== "object") return fallback;
  const next = { ...fallback };
  for (const [key, value] of Object.entries(incoming)) {
    if (!value || typeof value !== "object") continue;
    next[key] = {
      active: !!(value as { active?: boolean }).active,
      start: (value as { start?: string }).start ?? "08:00",
      end:
        (value as { end?: string }).end === "00:00"
          ? "23:59"
          : ((value as { end?: string }).end ?? "18:00"),
    };
  }
  return next;
}

export function mergeAiHours(
  incoming: AiWorkingHours | null | undefined,
  fallback: AiWorkingHours,
): AiWorkingHours {
  if (!incoming || typeof incoming !== "object") return fallback;
  return { ...fallback, ...incoming };
}
