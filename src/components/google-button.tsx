import * as React from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { rememberAuthRedirect, resolveAuthContinuePath } from "@/lib/auth-redirect";
import { verifyTurnstileForAuth } from "@/lib/turnstile.functions";
import { mapAuthErrorToPt } from "@/lib/auth-errors";

export function GoogleButton({
  label,
  blocked = false,
  blockedMessage,
  requireTurnstile = false,
  turnstileToken = null,
  onTurnstileMissing,
}: {
  label: string;
  /** Bloqueio lógico (ex.: termos) — clique mostra toast em vez de `disabled` silencioso. */
  blocked?: boolean;
  blockedMessage?: string;
  requireTurnstile?: boolean;
  turnstileToken?: string | null;
  onTurnstileMissing?: () => void;
}) {
  const { signInWithGoogle } = useAuth();
  const verifyTurnstile = useServerFn(verifyTurnstileForAuth);
  const [loading, setLoading] = React.useState(false);

  const handleClick = async () => {
    if (blocked) {
      toast.error(blockedMessage ?? "Não foi possível continuar.");
      return;
    }
    if (requireTurnstile && !turnstileToken?.trim()) {
      onTurnstileMissing?.();
      return;
    }
    setLoading(true);
    if (requireTurnstile) {
      try {
        await verifyTurnstile({ data: { turnstileToken: turnstileToken ?? undefined } });
      } catch (e) {
        setLoading(false);
        toast.error(mapAuthErrorToPt(e instanceof Error ? e.message : String(e)));
        return;
      }
    }
    if (typeof window !== "undefined") {
      const login = window.location.pathname === "/login";
      const dest = resolveAuthContinuePath(new URLSearchParams(window.location.search), {
        login,
      });
      if (dest) rememberAuthRedirect(dest);
    }
    const { error } = await signInWithGoogle();
    if (error) {
      setLoading(false);
      toast.error(error.message);
    }
    // on success, browser navigates away
  };

  return (
    <Button
      type="button"
      variant="outline"
      className={`w-full ${blocked ? "opacity-70" : ""}`}
      onClick={handleClick}
      disabled={loading}
      aria-disabled={blocked || loading}
    >
      {loading ? (
        <Loader2 size={14} className="animate-spin" />
      ) : (
        <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
          <path
            fill="currentColor"
            d="M12 10.2v3.9h5.5c-.2 1.4-1.6 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1S8.7 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.5-4.8 9.5-7.4 0-.5 0-.9-.1-1.3H12z"
          />
        </svg>
      )}
      {label}
    </Button>
  );
}
