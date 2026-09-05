/** Rótulos do perfil WhatsApp oficial — o dono não vê TIER_250 / UNKNOWN. */

export function formatWhatsAppQuality(raw: unknown): string {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s || s === "UNKNOWN" || s === "—" || s === "NULL") return "Ainda sem nota";
  if (s === "GREEN") return "Boa";
  if (s === "YELLOW") return "Regular";
  if (s === "RED") return "Ruim";
  return String(raw);
}

export function formatWhatsAppSendLimit(raw: unknown): string {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s || s === "UNKNOWN" || s === "—" || s === "NULL") return "Ainda sem limite informado";
  if (s.includes("UNLIMITED")) return "Sem limite diário";
  const withK = s.match(/TIER_(\d+)K\b/);
  if (withK) return `Até ${withK[1]}.000 conversas novas por dia`;
  const plain = s.match(/TIER_(\d+)\b/);
  if (plain) return `Até ${plain[1]} conversas novas por dia`;
  return String(raw);
}
