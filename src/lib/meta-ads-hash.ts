import { createHash } from "node:crypto";

export function hashSha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** E-mail em minúsculas e sem espaços, como a Meta pede antes do SHA-256. */
export function normalizeEmailForMeta(email: string | null | undefined): string | undefined {
  const normalized = email?.trim().toLowerCase() ?? "";
  if (!normalized.includes("@")) return undefined;
  return normalized;
}

export function hashEmailForMeta(email: string | null | undefined): string | undefined {
  const normalized = normalizeEmailForMeta(email);
  if (!normalized) return undefined;
  return hashSha256(normalized);
}
