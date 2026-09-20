import * as React from "react";
import { COOKIE_CONSENT_EVENT, hasMarketingConsent } from "@/lib/cookie-consent";
import { grantMetaMarketingConsent } from "@/lib/meta-pixel";

/** Sobe para true só depois do aceite de cookies de anúncio. */
export function useMarketingConsent(): boolean {
  const [allowed, setAllowed] = React.useState(false);
  React.useEffect(() => {
    const sync = () => {
      const ok = hasMarketingConsent();
      setAllowed(ok);
      if (ok) grantMetaMarketingConsent();
    };
    sync();
    window.addEventListener(COOKIE_CONSENT_EVENT, sync);
    return () => window.removeEventListener(COOKIE_CONSENT_EVENT, sync);
  }, []);
  return allowed;
}
