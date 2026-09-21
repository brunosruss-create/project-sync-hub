import * as React from "react";
import { turnstileSiteKey } from "@/lib/turnstile-enabled";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SCRIPT_ID = "cf-turnstile-api";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    opts: {
      sitekey: string;
      callback: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: (code?: string | number) => void;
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
  return new Promise((resolve, reject) => {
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
      if (window.turnstile?.render) {
        window.clearInterval(t);
        resolve();
        return;
      }
      if (n > 100) {
        window.clearInterval(t);
        reject(new Error("turnstile ready timeout"));
      }
    }, 50);
  });
}

function isDomainError(code: unknown): boolean {
  return Number(code) === 110200;
}

function isInvalidSitekeyError(code: unknown): boolean {
  const n = Number(code);
  return n === 110100 || n === 110110 || n === 400020 || n === 400070;
}

export function TurnstileField({
  onToken,
  resetKey = 0,
  loadErrorMessage,
  domainErrorMessage,
  sitekeyErrorMessage,
}: {
  onToken: (token: string | null) => void;
  resetKey?: number;
  loadErrorMessage?: string;
  domainErrorMessage?: string;
  sitekeyErrorMessage?: string;
}) {
  const [errorKind, setErrorKind] = React.useState<"load" | "domain" | "key" | null>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const widgetIdRef = React.useRef<string | null>(null);
  const onTokenRef = React.useRef(onToken);
  onTokenRef.current = onToken;
  const siteKey = turnstileSiteKey();

  React.useEffect(() => {
    if (!siteKey || !containerRef.current) return;
    let cancelled = false;

    setErrorKind(null);
    void loadTurnstileScript()
      .then(() => whenTurnstileReady())
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile?.render) {
          if (!cancelled) setErrorKind("load");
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
        containerRef.current.replaceChildren();
        onTokenRef.current(null);
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: "light",
          size: "normal",
          appearance: "always",
          callback: (token) => {
            setErrorKind(null);
            onTokenRef.current(token);
          },
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": (code) => {
            onTokenRef.current(null);
            if (isDomainError(code)) {
              setErrorKind("domain");
              return;
            }
            if (isInvalidSitekeyError(code)) {
              setErrorKind("key");
              return;
            }
            const n = Number(code);
            if (n === 110600 || n === 110620 || n === 200500) return;
            setErrorKind("load");
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setErrorKind("load");
          onTokenRef.current(null);
        }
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

  const errorText =
    errorKind === "domain"
      ? domainErrorMessage || loadErrorMessage
      : errorKind === "key"
        ? sitekeyErrorMessage || loadErrorMessage
        : errorKind === "load"
          ? loadErrorMessage
          : null;

  return (
    <div>
      <div
        ref={containerRef}
        style={{ minHeight: 65, width: "100%" }}
        aria-hidden={false}
      />
      {errorText ? (
        <p style={{ fontSize: 11, color: "var(--danger)", marginTop: 6 }}>{errorText}</p>
      ) : null}
    </div>
  );
}
