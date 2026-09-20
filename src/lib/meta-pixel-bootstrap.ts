import { PIXEL_SRC } from "@/lib/meta-pixel-constants";

/** Só dígitos — id público do pixel no HTML. */
export function sanitizeMetaPixelId(pixelId: string): string | null {
  const digits = pixelId.replace(/\D/g, "");
  return digits.length >= 10 ? digits : null;
}

/** Stub Meta + Consent Mode (revoke) + init; carrega fbevents.js async. */
export function buildMetaPixelBootstrapScript(pixelId: string): string {
  const id = sanitizeMetaPixelId(pixelId);
  if (!id) return "";
  return (
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?" +
    "n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;" +
    "n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;" +
    `t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','${PIXEL_SRC}');` +
    `fbq('consent','revoke');fbq('init','${id}');`
  );
}
