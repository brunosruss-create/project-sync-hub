import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRouterState } from "@tanstack/react-router";
import { formatDate, formatRelative, t, type MessageKey, type UiLocale } from "@/i18n";
import { DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import { getWorkspaceUiLocale } from "@/i18n/i18n.functions";
import {
  persistPublicLocale,
  resolvePublicLocale,
} from "@/i18n/public-locale";

export type LocaleApi = {
  locale: UiLocale;
  timezone: string;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  formatDate: (date: Date) => string;
  formatRelative: (iso: string | null) => string;
};

function apiFor(locale: UiLocale, timezone: string): LocaleApi {
  return {
    locale,
    timezone,
    t: (key, vars) => t(locale, key, vars),
    formatDate: (date) => formatDate(locale, date, timezone),
    formatRelative: (iso) => formatRelative(locale, iso),
  };
}

const LocaleContext = React.createContext<LocaleApi>(apiFor("pt", DEFAULT_BUSINESS_TIMEZONE));

/** Landing, login, termos — cookie / URL / browser. Sem workspace. */
export function PublicLocaleProvider({
  children,
  forceLocale,
}: {
  children: React.ReactNode;
  forceLocale?: UiLocale;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [locale, setLocale] = React.useState<UiLocale>(
    () => forceLocale ?? resolvePublicLocale({ pathname }),
  );

  React.useEffect(() => {
    const next = forceLocale ?? resolvePublicLocale({ pathname });
    setLocale(next);
    persistPublicLocale(next);
  }, [forceLocale, pathname]);

  const value = React.useMemo(() => apiFor(locale, DEFAULT_BUSINESS_TIMEZONE), [locale]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const fetchFn = useServerFn(getWorkspaceUiLocale);
  const q = useQuery({
    queryKey: ["workspace-ui-locale"],
    queryFn: () => fetchFn(),
    staleTime: 30_000,
  });
  const locale: UiLocale = q.data?.locale ?? "pt";
  const timezone = q.data?.timezone ?? DEFAULT_BUSINESS_TIMEZONE;
  const api = React.useMemo(() => apiFor(locale, timezone), [locale, timezone]);
  return <LocaleContext.Provider value={api}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleApi {
  return React.useContext(LocaleContext);
}
