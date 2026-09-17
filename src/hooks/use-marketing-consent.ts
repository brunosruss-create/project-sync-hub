import * as React from "react";
import { COOKIE_CONSENT_EVENT, hasMarketingConsent } from "@/lib/cookie-consent";

/** Sobe para true só depois do aceite de cookies de anúncio. */
export function useMarketingConsent(): boolean {
  const [allowed, setAllowed] = React.useState(false);
  React.useEffect(() => {
    const sync = () => setAllowed(hasMarketingConsent());
    sync();
    window.addEventListener(COOKIE_CONSENT_EVENT, sync);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, sync);
  }, []);
  return allowed;
}
