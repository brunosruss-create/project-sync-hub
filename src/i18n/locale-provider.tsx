import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRouterState } from "@tanstack/react-router";
import {
  formatDate,
  formatRelative,
  localeToBcp47,
  t,
  type MessageKey,
  type UiLocale,
} from "@/i18n";
import { DEFAULT_BUSINESS_TIMEZONE } from "@/i18n/timezones";
import { DEFAULT_BUSINESS_COUNTRY } from "@/lib/business-country";
import {
  DEFAULT_SERVICE_CURRENCY,
  formatServiceMoney,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { getWorkspaceUiLocale } from "@/i18n/i18n.functions";
import { resolvePublicLocale } from "@/i18n/public-locale";
import { useAuth } from "@/hooks/use-auth";
import { usePublicHomeRedirects } from "@/features/marketing/use-public-home-redirects";

export type LocaleApi = {
  locale: UiLocale;
  timezone: string;
  /** País do negócio (ISO alpha-2). Decide DDI e campos fiscais da tela. */
  country: string;
  /** Moeda em que o lojista cobra os clientes dele. */
  serviceCurrency: ServiceCurrency;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  formatDate: (date: Date) => string;
  formatRelative: (iso: string | null) => string;
  /** Preço de serviço (menor unidade) já na moeda e no idioma do workspace. */
  formatMoney: (minorUnits: number) => string;
};

function apiFor(
  locale: UiLocale,
  timezone: string,
  country: string = DEFAULT_BUSINESS_COUNTRY,
  serviceCurrency: ServiceCurrency = DEFAULT_SERVICE_CURRENCY,
): LocaleApi {
  return {
    locale,
    timezone,
    country,
    serviceCurrency,
    t: (key, vars) => t(locale, key, vars),
    formatDate: (date) => formatDate(locale, date, timezone),
    formatRelative: (iso) => formatRelative(locale, iso),
    formatMoney: (minorUnits) => formatServiceMoney(minorUnits, serviceCurrency, locale),
  };
}

const LocaleContext = React.createContext<LocaleApi>(apiFor("pt", DEFAULT_BUSINESS_TIMEZONE));

/** `<html lang>` — leitor de tela e buscador leem daqui, não do conteúdo. */
function useHtmlLang(locale: UiLocale) {
  React.useEffect(() => {
    document.documentElement.lang = localeToBcp47(locale);
  }, [locale]);
}

/** Landing, login, termos — `resolved` manda no idioma (URL/cookie/workspace); logado só herda fuso/moeda do negócio. */
export function PublicLocaleProvider({
  children,
  forceLocale,
}: {
  children: React.ReactNode;
  forceLocale?: UiLocale;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr ?? "" });
  const search = searchStr ? `?${searchStr.replace(/^\?/, "")}` : "";
  const { user, loading: authLoading } = useAuth();
  const fetchFn = useServerFn(getWorkspaceUiLocale);
  const wsQ = useQuery({
    queryKey: ["workspace-ui-locale-public"],
    queryFn: () => fetchFn(),
    enabled: Boolean(user) && !authLoading,
    staleTime: 30_000,
  });

  const workspaceLocale = user ? wsQ.data?.locale : null;
  usePublicHomeRedirects(user ? workspaceLocale : null);

  const resolved =
    forceLocale ??
    resolvePublicLocale({
      pathname,
      search,
      workspaceLocale,
    });

  useHtmlLang(resolved);

  const value = React.useMemo(() => {
    if (user && wsQ.data) {
      return apiFor(
        resolved,
        wsQ.data.timezone,
        wsQ.data.country,
        wsQ.data.serviceCurrency,
      );
    }
    return apiFor(resolved, DEFAULT_BUSINESS_TIMEZONE);
  }, [user, wsQ.data, resolved]);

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
  const country = q.data?.country ?? DEFAULT_BUSINESS_COUNTRY;
  const serviceCurrency = q.data?.serviceCurrency ?? DEFAULT_SERVICE_CURRENCY;
  useHtmlLang(locale);
  const api = React.useMemo(
    () => apiFor(locale, timezone, country, serviceCurrency),
    [locale, timezone, country, serviceCurrency],
  );
  return <LocaleContext.Provider value={api}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleApi {
  return React.useContext(LocaleContext);
}
