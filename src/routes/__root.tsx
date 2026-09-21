import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { AuthProvider } from "@/hooks/use-auth";
import { ThemeProvider } from "@/hooks/use-theme";
import { Toaster } from "@/components/ui/sonner";
import { BrandFavicon, BrandFontLoader } from "@/components/brand-mark";
import { PublicLocaleProvider, useLocale } from "@/i18n/locale-provider";
import { CookieConsentBanner } from "@/features/marketing/cookie-consent-banner";
import { buildMetaPixelBootstrapScript } from "@/lib/meta-pixel-bootstrap";
import { getPublicRootShell } from "@/lib/public-root-shell.functions";

const FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%230a0a0a'/%3E%3Cg fill='%23c8c8c8' transform='translate(8.5,7)'%3E%3Crect x='0' y='0' width='15' height='2.6'/%3E%3Crect x='0' y='15.4' width='15' height='2.6'/%3E%3Cpolygon points='12.4,2.5 15,2.5 9.2,8.2 6.6,8.2'/%3E%3Cpolygon points='8,10 10.6,10 2.6,15.5 0,15.5'/%3E%3C/g%3E%3C/svg%3E";

function NotFoundComponent() {
  const { t } = useLocale();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-semibold text-foreground">404</h1>
        <p className="mt-4 text-muted-foreground">{t("common.notFound")}</p>
        <Link to="/" className="mt-6 inline-block text-sm font-medium text-accent hover:underline">
          {t("common.backHome")}
        </Link>
      </div>
    </div>
  );
}

const ROOT_HEAD_META = [
  { charSet: "utf-8" },
  { name: "viewport", content: "width=device-width, initial-scale=1" },
  { title: "chatzen — Sistema operacional do seu WhatsApp" },
  {
    name: "description",
    content:
      "chatzen centraliza conversas, agenda e equipe num único painel inteligente para o seu WhatsApp comercial.",
  },
] as const;

const ROOT_HEAD_LINKS = [
  { rel: "stylesheet", href: appCss },
  { rel: "icon", href: FAVICON },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" as const },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400&display=swap",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;700&family=Bebas+Neue&family=Montserrat:wght@400;700&family=Poppins:wght@400;700&family=Oswald:wght@400;700&family=Inter:wght@400;700&family=DM+Sans:wght@400;700&family=Lato:wght@400;700&family=Nunito:wght@400;700&family=Dancing+Script:wght@400;700&family=Caveat:wght@400;700&display=swap",
  },
];

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  loader: () => getPublicRootShell(),
  head: ({ loaderData }) => {
    const pixelBootstrap = loaderData?.metaPixelId
      ? buildMetaPixelBootstrapScript(loaderData.metaPixelId)
      : "";
    return {
      meta: [...ROOT_HEAD_META],
      links: [...ROOT_HEAD_LINKS],
      ...(pixelBootstrap
        ? {
            scripts: [{ type: "text/javascript", children: pixelBootstrap }],
          }
        : {}),
    };
  },
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  shellComponent: RootDocument,
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RootComponent() {
  const { gdprCookieUi } = Route.useLoaderData();
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AuthProvider>
          <PublicLocaleProvider>
          <BrandFontLoader />
          <BrandFavicon />
          <Outlet />
          <CookieConsentBanner showEssentialOnlyButton={gdprCookieUi === true} />
          <Toaster />
          </PublicLocaleProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("chatzen-theme")||localStorage.getItem("zapflow-theme");if(t==="light"||t==="dark"){document.documentElement.setAttribute("data-theme",t);}}catch(e){}})();`;

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
