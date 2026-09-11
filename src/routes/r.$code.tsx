import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { persistReferralCode } from "@/lib/affiliate-commission";
import { resolvePublicAffiliateReferral } from "@/lib/affiliates.functions";

export const Route = createFileRoute("/r/$code")({
  component: AffiliateRefRedirect,
});

function AffiliateRefRedirect() {
  const { code } = Route.useParams();
  const resolveFn = useServerFn(resolvePublicAffiliateReferral);
  React.useEffect(() => {
    let cancelled = false;
    void resolveFn({ data: { code } }).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        persistReferralCode(code);
        window.location.replace(`/signup?ref=${encodeURIComponent(code)}`);
        return;
      }
      window.location.replace("/signup");
    });
    return () => {
      cancelled = true;
    };
  }, [code, resolveFn]);
  return (
    <p style={{ padding: 24, fontSize: 14, color: "var(--text-muted)" }}>Abrindo seu cadastro…</p>
  );
}
