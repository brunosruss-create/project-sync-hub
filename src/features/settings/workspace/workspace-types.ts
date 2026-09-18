/** Alinhado ao zod em updateWorkspaceProfile → business_general_info_custom */
export const MAX_BUSINESS_CUSTOM_FACTS = 20;

/** Alinhado ao zod em updateWorkspaceAiConfig → ai_custom_questions */
export const MAX_AI_CUSTOM_QUESTIONS = 20;

export type CustomFact = { id: string; label: string; value: boolean | null; note?: string };

export type Hours = Record<string, { active: boolean; start: string; end: string }>;

export const WORKSPACE_DAYS = [
  { key: "mon", labelKey: "days.mon" as const },
  { key: "tue", labelKey: "days.tue" as const },
  { key: "wed", labelKey: "days.wed" as const },
  { key: "thu", labelKey: "days.thu" as const },
  { key: "fri", labelKey: "days.fri" as const },
  { key: "sat", labelKey: "days.sat" as const },
  { key: "sun", labelKey: "days.sun" as const },
] as const;

export function defaultBusinessHours(): Hours {
  return Object.fromEntries(
    WORKSPACE_DAYS.map((d) => [d.key, { active: d.key !== "sun", start: "08:00", end: "18:00" }]),
  );
}

export type WorkspaceProfilePayload = {
  business_name?: string;
  business_description?: string;
  segment_id?: string | null;
  business_hours?: Hours | null;
  business_timezone?: string;
  welcome_message?: string;
  welcome_message_enabled?: boolean;
  business_address?: string;
  business_phone?: string;
  business_website?: string;
  business_logo_url?: string;
  business_cep?: string;
  business_street?: string;
  business_address_number?: string;
  business_address_complement?: string;
  business_neighborhood?: string;
  business_city?: string;
  business_state?: string;
  business_document_type?: import("@/lib/cpf-cnpj").DocumentType | null;
  business_document_number?: string;
  business_legal_name?: string;
  business_general_info?: Record<string, boolean>;
  business_general_info_included?: string[] | null;
  business_general_info_custom?: CustomFact[];
  business_general_info_notes?: Record<string, string>;
  segment_general_info_defaults?: string[];
  ui_locale?: string;
  chat_locale?: string;
  business_country?: string;
  service_currency?: string;
};
