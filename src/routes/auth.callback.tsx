import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import {
  consumeAuthRedirect,
  goAfterAuthCheckingAdmin,
  rememberAuthRedirect,
  resolveAuthCallbackDestination,
  safeRedirect,
} from "@/lib/auth-redirect";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallback,
});

function isRecoveryCallback(): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("type") === "recovery") return true;
  const hash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  return new URLSearchParams(hash).get("type") === "recovery";
}

function AuthCallback() {
  const navigate = useNavigate();

  React.useEffect(() => {
    const recovery = isRecoveryCallback();
    const search = new URLSearchParams(window.location.search);
    const next = safeRedirect(search.get("next"));
    if (next) rememberAuthRedirect(next);
    const dest = resolveAuthCallbackDestination(search, consumeAuthRedirect() ?? next);

    const finish = (session: boolean, event?: string) => {
      if (event === "PASSWORD_RECOVERY" || recovery) {
        navigate({ to: "/reset-password" });
        return;
      }
      if (session) {
        void goAfterAuthCheckingAdmin(dest);
        return;
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      finish(!!session, event);
    });

    void supabase.auth.getSession().then(({ data: { session } }) => {
      finish(!!session);
    });

    const timeout = setTimeout(() => {
      const fallback = safeRedirect(dest);
      if (fallback) window.location.assign(fallback);
      else navigate({ to: "/login" });
    }, 8000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timeout);
    };
  }, [navigate]);

  return (
    <div
      className="flex min-h-screen items-center justify-center"
      style={{ background: "var(--bg-base)" }}
    >
      <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Finalizando…</p>
    </div>
  );
}
