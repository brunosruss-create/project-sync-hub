export type ServiceStatus = "active" | "inactive" | "draft";

export type ServiceKind = "consultation" | "service";

export type PriceDisclosurePolicy = "always" | "on_request" | "never";

export type PhotoSendPolicy = "never" | "on_request" | "proactive";

export type ServicePhoto = { id: string; url: string; caption: string; mime: string };

export function parseServiceKind(value: unknown): ServiceKind {
  return value === "consultation" ? "consultation" : "service";
}

/**
 * Formatos que o WhatsApp renderiza como imagem. AVIF/HEIC ficam de fora —
 * enviar nesses formatos vira falha silenciosa ou anexo de documento.
 * Mora aqui (módulo puro) de propósito: é usado pela UI de upload E pelo
 * envio server-side, e este arquivo pode ser importado dos dois lados sem
 * arrastar `supabaseAdmin` pro bundle do cliente.
 */
export const WHATSAPP_IMAGE_MIMES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

export interface Service {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  duration_minutes: number;
  buffer_minutes: number;
  color: string;
  status: ServiceStatus;
  kind: ServiceKind;
  created_at: Date;
  // null = herda a política de preço do workspace (Agente IA).
  price_disclosure_policy: PriceDisclosurePolicy | null;
  // null = herda a política de envio de fotos do workspace (Agente IA).
  photo_send_policy: PhotoSendPolicy | null;
  photos: ServicePhoto[];
  reminder_enabled: boolean;
}

/** Mapeia uma linha de `services` — um único lugar para defaults de coluna. */
export function mapServiceRow(s: Record<string, unknown>): Service {
  return {
    id: String(s.id ?? ""),
    name: String(s.name ?? ""),
    description: typeof s.description === "string" ? s.description : "",
    price_cents: typeof s.price_cents === "number" ? s.price_cents : 0,
    duration_minutes: typeof s.duration_minutes === "number" ? s.duration_minutes : 30,
    buffer_minutes: typeof s.buffer_minutes === "number" ? s.buffer_minutes : 0,
    color: typeof s.color === "string" ? s.color : "#25C880",
    status: (s.status as ServiceStatus) ?? "active",
    kind: parseServiceKind(s.kind),
    created_at: s.created_at ? new Date(String(s.created_at)) : new Date(),
    price_disclosure_policy: (s.price_disclosure_policy as PriceDisclosurePolicy | null) ?? null,
    photo_send_policy: (s.photo_send_policy as PhotoSendPolicy | null) ?? null,
    photos: Array.isArray(s.photos) ? (s.photos as ServicePhoto[]) : [],
    reminder_enabled: s.reminder_enabled !== false,
  };
}

export const PRESET_COLORS = [
  "#25C880",
  "#3B82F6",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#64748B",
];

export const SEED_SERVICES: Service[] = [
  {
    id: "srv-1",
    name: "Avaliação",
    description: "Primeira conversa para entender a necessidade.",
    price_cents: 8990,
    duration_minutes: 30,
    buffer_minutes: 0,
    color: "#25C880",
    status: "active",
    kind: "service",
    created_at: new Date(),
    price_disclosure_policy: null,
    photo_send_policy: null,
    photos: [],
    reminder_enabled: true,
  },
  {
    id: "srv-2",
    name: "Serviço 1",
    description: "Atendimento padrão de 1 hora.",
    price_cents: 15000,
    duration_minutes: 60,
    buffer_minutes: 0,
    color: "#F59E0B",
    status: "active",
    kind: "service",
    created_at: new Date(),
    price_disclosure_policy: null,
    photo_send_policy: null,
    photos: [],
    reminder_enabled: true,
  },
  {
    id: "srv-3",
    name: "Serviço 2",
    description: "Atendimento intermediário.",
    price_cents: 12990,
    duration_minutes: 45,
    buffer_minutes: 0,
    color: "#3B82F6",
    status: "active",
    kind: "service",
    created_at: new Date(),
    price_disclosure_policy: null,
    photo_send_policy: null,
    photos: [],
    reminder_enabled: true,
  },
  {
    id: "srv-4",
    name: "Serviço 3",
    description: "Atendimento mais longo.",
    price_cents: 24500,
    duration_minutes: 90,
    buffer_minutes: 0,
    color: "#EF4444",
    status: "active",
    kind: "service",
    created_at: new Date(),
    price_disclosure_policy: null,
    photo_send_policy: null,
    photos: [],
    reminder_enabled: true,
  },
  {
    id: "srv-5",
    name: "Serviço 4",
    description: "Atendimento estendido.",
    price_cents: 35000,
    duration_minutes: 240,
    buffer_minutes: 0,
    color: "#8B5CF6",
    status: "draft",
    kind: "service",
    created_at: new Date(),
    price_disclosure_policy: null,
    photo_send_policy: null,
    photos: [],
    reminder_enabled: true,
  },
];

export function formatCurrencyBRL(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function formatServicePrice(cents: number, kind: ServiceKind = "service") {
  if (kind === "consultation" && (!cents || cents <= 0)) return "Gratuita";
  return formatCurrencyBRL(cents);
}

export const KIND_LABEL: Record<ServiceKind, string> = {
  consultation: "Consulta",
  service: "Serviço",
};

export function compareServicesForList(a: Service, b: Service) {
  if (a.kind !== b.kind) return a.kind === "consultation" ? -1 : 1;
  return a.name.localeCompare(b.name, "pt-BR");
}

export function parseCurrencyToCents(input: string): number {
  const digits = input.replace(/\D/g, "");
  if (!digits) return 0;
  return parseInt(digits, 10);
}

export function formatCurrencyInput(cents: number): string {
  const reais = cents / 100;
  return reais.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

export const STATUS_LABEL: Record<ServiceStatus, string> = {
  active: "Ativo",
  inactive: "Inativo",
  draft: "Rascunho",
};

export const STATUS_COLOR: Record<ServiceStatus, string> = {
  active: "#25C880",
  inactive: "#64748B",
  draft: "#F59E0B",
};
