/** Ligar no .env (`VITE_GOOGLE_AUTH=true`) só depois do OAuth no Supabase/Google Cloud. */
export function isGoogleAuthEnabled(): boolean {
  return import.meta.env.VITE_GOOGLE_AUTH === "true";
}
