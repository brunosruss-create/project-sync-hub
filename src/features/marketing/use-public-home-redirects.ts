import * as React from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import type { UiLocale } from "@/i18n";
import {
  publicLocaleHref,
  redirectHrefForLegacyLangQuery,
} from "@/i18n/public-locale";

/** Normaliza `/` (lang query legado + logado EN/ES → URL canônica). */
export function usePublicHomeRedirects(workspaceLocale: UiLocale | null | undefined) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr ?? "" });
  const { user, loading: authLoading } = useAuth();

  React.useEffect(() => {
    if (authLoading) return;
    const search = searchStr ? `?${searchStr.replace(/^\?/, "")}` : "";
    const currentHref = `${pathname}${search}`;

    const legacy = redirectHrefForLegacyLangQuery(pathname, search);
    if (legacy && legacy !== currentHref) {
      void navigate({ href: legacy, replace: true });
      return;
    }

    if (!user || pathname !== "/") return;
    if (workspaceLocale === "en" || workspaceLocale === "es") {
      const href = publicLocaleHref(workspaceLocale, search);
      if (href !== currentHref) {
        void navigate({ href, replace: true });
      }
    }
  }, [authLoading, user, pathname, searchStr, workspaceLocale, navigate]);
}
