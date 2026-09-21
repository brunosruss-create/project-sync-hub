import * as React from "react";
import { turnstileSiteKey } from "@/lib/turnstile-enabled";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/api.js?render=explicit";
const SCRIPT_ID = "cf-turnstile-api";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    opts: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
      theme?: "light" | "dark" | "auto";
      size?: "normal" | "compact" | "flexible";
      appearance?: "always" | "execute" | "interaction-only";
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
  ready?: (cb: () => void) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile?.render) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      if (window.turnstile?.render) {
        resolve();
        return;
      }
      if (existing.dataset.loaded === "1") {
        resolve();
        return;
      }
      existing.addEventListener(
        "load",
        () => {
          existing.dataset.loaded = "1";
          resolve();
        },
        { once: true },
      );
      existing.addEventListener("error", () => reject(new Error("turnstile script")), {
        once: true,
      });
      return;
    }
    const s = document.createElement("script");
    s.id = SCRIPT_ID;
    s.src = SCRIPT_SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => {
      s.dataset.loaded = "1";
      resolve();
    };
    s.onerror = () => reject(new Error("turnstile script"));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

function whenTurnstileReady(): Promise<void> {
  return new Promise((resolve) => {
    if (window.turnstile?.render) {
      resolve();
      return;
    }
    if (window.turnstile?.ready) {
      window.turnstile.ready(() => resolve());
      return;
    }
    let n = 0;
    const t = window.setInterval(() => {
      n += 1;
      if (window.turnstile?.render || n > 100) {
        window.clearInterval(t);
        resolve();
      }
    }, 50);
  });
}

export function TurnstileField({
  onToken,
  resetKey = 0,
  loadErrorMessage,
}: {
  onToken: (token: string | null) => void;
  resetKey?: number;
  loadErrorMessage?: string;
}) {
  const [loadError, setLoadError] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<string | null>(null);
  const onTokenRef = React.useRef(onToken);
  onTokenRef.current = onToken;
  const siteKey = turnstileSiteKey();

  React.useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;

    setLoadError(false);
    void loadTurnstileScript()
      .then(() => whenTurnstileReady())
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile?.render) {
          if (!cancelled) setLoadError(true);
          return;
        }
        if (widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            /* ignore */
          }
          widgetIdRef.current = null;
        }
        onTokenRef.current(null);
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "auto",
          size: "normal",
          appearance: "always",
          callback: (token) => {
            setLoadError(false);
            onTokenRef.current(token);
          },
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => {
            setLoadError(true);
            onTokenRef.current(null);
          },
        });
      })
      .catch(() => {
        setLoadError(true);
        onTokenRef.current(null);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          /* ignore */
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, resetKey]);

  if (!siteKey) return null;

  return (
    <div>
      <div ref={containerRef} style={{ minHeight: 65 }} aria-hidden={false} />
      {loadError && loadErrorMessage ? (
        <p style={{ fontSize: 11, color: "var(--danger)", marginTop: 6 }}>{loadErrorMessage}</p>
      ) : null}
    </div>
  );
}
