/**
 * Botão Google em login/signup. OAuth precisa estar no Supabase + Google Cloud.
 * Ligado por padrão; desligue só com `VITE_GOOGLE_AUTH=false` (preview/staging).
 */
export function isGoogleAuthEnabled(): boolean {
  return import.meta.env.VITE_GOOGLE_AUTH !== "false";
}
