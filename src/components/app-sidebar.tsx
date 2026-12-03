import * as React from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  LayoutDashboard,
  MessageSquare,
  Users,
  BarChart3,
  Settings,
  Tag,
  Calendar,
  Shield,
  Columns3,
  Share2,
  Plug,
  FileText,
  Plus,
  MessageCircle,
  Zap,
  Megaphone,
  Receipt,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useProfile } from "@/hooks/use-profile";
import { useSalesSettings } from "@/features/sales/sale-ui";
import { useRole } from "@/hooks/use-role";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { getWorkspaceProfile } from "@/lib/onboarding.functions";
import { BrandLockup } from "@/components/brand-mark";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { SETTINGS_ITEMS, isSettingsPath } from "@/features/settings/nav-items";
import { countSocialCommentsUnread } from "@/lib/social-comments.functions";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

/** Largura recolhida (só ícones) e expandida (ícones + rótulos). */
const RAIL_WIDTH = 64;
const EXPANDED_WIDTH = 232;
const SIDEBAR_PREF_KEY = "zf:sidebar-expanded";

/**
 * Conversas e Kanban são telas distintas de propósito: uma é lista+conversa
 * lado a lado (fluxo de atendimento), a outra é board por etapa (gestão).
 * As duas usam o MESMO ConversationPanel — o que não pode voltar a existir
 * são dois componentes de chat, que foi como respostas rápidas ficaram só
 * de um lado sem ninguém notar.
 */
type NavItem = {
  id: "dashboard" | "conversations" | "broadcast" | "kanban" | "schedule" | "services" | "contacts" | "sales" | "connections" | "social" | "reports" | "settings" | "super-admin";
  labelKey: MessageKey;
  to: string;
  icon: React.ComponentType<{ size?: number }>;
  agentVisible: boolean;
};

const ALL_ITEMS: NavItem[] = [
  { id: "dashboard", labelKey: "rail.dashboard", to: "/dashboard", icon: LayoutDashboard, agentVisible: false },
  { id: "conversations", labelKey: "rail.conversations", to: "/conversations-chat", icon: MessageSquare, agentVisible: true },
  { id: "broadcast", labelKey: "rail.broadcast", to: "/conversations/broadcast", icon: Megaphone, agentVisible: false },
  { id: "kanban", labelKey: "rail.kanban", to: "/inbox", icon: Columns3, agentVisible: true },
  { id: "schedule", labelKey: "rail.schedule", to: "/schedule", icon: Calendar, agentVisible: true },
  { id: "services", labelKey: "rail.services", to: "/services", icon: Tag, agentVisible: false },
  { id: "contacts", labelKey: "rail.contacts", to: "/contacts", icon: Users, agentVisible: true },
  { id: "sales", labelKey: "rail.sales", to: "/sales", icon: Receipt, agentVisible: true },
  { id: "connections", labelKey: "rail.connections", to: "/connections", icon: Plug, agentVisible: false },
  { id: "social", labelKey: "rail.social", to: "/social/posts", icon: Share2, agentVisible: true },
  { id: "reports", labelKey: "rail.reports", to: "/reports", icon: BarChart3, agentVisible: false },
  { id: "settings", labelKey: "rail.settings", to: "/settings/profile", icon: Settings, agentVisible: true },
  { id: "super-admin", labelKey: "rail.superAdmin", to: "/super-admin/workspaces", icon: Shield, agentVisible: false },
];

export function AppSidebar() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { t } = useLocale();
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const { caps } = useWorkspacePlan();
  const { isAgent } = useRole();
  const { isSuperAdmin } = useIsSuperAdmin();
  const getWorkspaceProfileFn = useServerFn(getWorkspaceProfile);
  const unreadCommentsFn = useServerFn(countSocialCommentsUnread);
  const { data: workspaceProfile } = useQuery({
    queryKey: ["workspace-profile"],
    queryFn: () => getWorkspaceProfileFn(),
  });
  const { data: commentsUnread } = useQuery({
    queryKey: ["social-comments-unread"],
    queryFn: () => unreadCommentsFn(),
    enabled: caps.publish_social,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
  const commentsUnreadTotal = commentsUnread?.total ?? 0;
  const salesSettings = useSalesSettings();
  const items = (isAgent ? ALL_ITEMS.filter((i) => i.agentVisible) : ALL_ITEMS)
    .filter((i) => i.id !== "super-admin" || isSuperAdmin)
    // Vendas só aparece com o módulo ligado no workspace.
    .filter((i) => i.id !== "sales" || salesSettings.data?.enabled === true);

  /**
   * O rail é fixo — largura de ícone, sem alternador. Quem tem sub-itens
   * (só Configurações hoje) abre um flyout no hover, em vez de empurrar a
   * página inteira para o lado.
   */
  const [flyout, setFlyout] = React.useState<null | "settings" | "redes">(null);
  const closeTimer = React.useRef<number | null>(null);

  /**
   * Recolhido (rail de ícones) x expandido (ícones + rótulos + identidade).
   * Preferência persiste no localStorage. Começa recolhido no SSR para evitar
   * mismatch de hidratação; lê a preferência real depois de montar.
   */
  const [expanded, setExpanded] = React.useState(false);
  React.useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_PREF_KEY);
      if (saved !== null) setExpanded(saved === "1");
    } catch {}
  }, []);
  const toggleExpanded = React.useCallback(() => {
    setExpanded((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(SIDEBAR_PREF_KEY, next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);
  const sidebarWidth = expanded ? EXPANDED_WIDTH : RAIL_WIDTH;

  const openFlyout = React.useCallback((kind: "settings" | "redes") => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setFlyout(kind);
  }, []);

  /**
   * Fechar com atraso é o que torna menu de hover usável: sair da engrenagem
   * em direção ao painel passa por um vão de alguns pixels, e fechar na hora
   * mataria o menu no meio do caminho do mouse.
   */
  const scheduleClose = React.useCallback(() => {
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setFlyout(null), 180);
  }, []);

  React.useEffect(
    () => () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  // Navegar fecha o flyout: sem isto ele fica aberto sobre a página nova até
  // o mouse sair, escondendo justamente o conteúdo que acabou de ser aberto.
  React.useEffect(() => {
    setFlyout(null);
  }, [path]);

  const name =
    profile?.full_name ||
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] ||
    t("chrome.fallbackUser");
  const email = profile?.email ?? user?.email ?? null;
  const avatar =
    profile?.avatar_url || (user?.user_metadata?.avatar_url as string | undefined);
  const businessName = workspaceProfile?.business_name || t("chrome.fallbackBusiness");

  return (
    <TooltipProvider delayDuration={0}>
      <div className="hidden md:block shrink-0" style={{ position: "relative" }}>
      <aside
        className="flex flex-col"
        style={{
          width: sidebarWidth,
          height: "100vh",
          background: "var(--bg-surface)",
          borderRight: "1px solid var(--border)",
          overflow: "hidden",
          transition: "width 160ms ease-out",
        }}
      >
        {/* Identidade: wordmark chatzen + workspace do cliente. */}
        {expanded ? (
          <div className="flex flex-col" style={{ padding: "14px 12px 10px", gap: 14 }}>
            <BrandLockup markSize={26} wordHeight={16} />
            <div className="flex items-center" style={{ gap: 8 }}>
              <div
                className="flex items-center justify-center"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "var(--radius-pill)",
                  border: "1px solid var(--border)",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-muted)",
                  flexShrink: 0,
                }}
              >
                {businessName.charAt(0).toUpperCase()}
              </div>
              <span
                className="truncate"
                style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)", minWidth: 0 }}
              >
                {businessName}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center" style={{ padding: "14px 8px 10px", gap: 10 }}>
            <BrandLockup markSize={26} collapsed />
            <Tooltip>
              <TooltipTrigger asChild>
                <div
                  className="flex items-center justify-center"
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid var(--border)",
                    fontSize: 11,
                    fontWeight: 600,
                    color: "var(--text-muted)",
                    cursor: "default",
                  }}
                >
                  {businessName.charAt(0).toUpperCase()}
                </div>
              </TooltipTrigger>
              <TooltipContent side="right">{businessName}</TooltipContent>
            </Tooltip>
          </div>
        )}

        {/* Nav */}
        <nav className="flex-1" style={{ padding: "8px 0", minHeight: 0, overflowY: "auto" }}>
          <ul className="flex flex-col" style={{ gap: 2 }}>
            {items.map((item) => {
              const label = t(item.labelKey);
              const hasFlyout = item.id === "settings" || item.id === "social";
              const flyoutKind = item.id === "settings" ? "settings" : item.id === "social" ? "redes" : null;
              const active = item.id === "settings"
                ? isSettingsPath(path)
                : item.id === "dashboard"
                  ? path === "/dashboard"
                  : item.id === "social"
                    ? path.startsWith("/social")
                    : item.id === "broadcast"
                      ? path.startsWith("/conversations/broadcast")
                      : path.startsWith(item.to);
              const Icon = item.icon;
              const highlighted = active || (flyoutKind !== null && flyout === flyoutKind);
              const linkEl = (
                <Link
                  to={item.to}
                  className="flex items-center transition-colors"
                  style={{
                    height: 40,
                    ...(expanded
                      ? { width: "100%", padding: "0 16px", gap: 12, justifyContent: "flex-start", borderRadius: 0 }
                      : { width: 40, margin: "0 auto", justifyContent: "center", borderRadius: "var(--radius-pill)" }),
                    color: highlighted ? "var(--brand-400)" : "var(--text-primary)",
                    background: highlighted
                      ? "color-mix(in oklab, var(--brand-400) 10%, transparent)"
                      : "transparent",
                  }}
                  onMouseEnter={(e) => {
                    if (!highlighted) e.currentTarget.style.background = "var(--bg-overlay)";
                  }}
                  onMouseLeave={(e) => {
                    if (!highlighted) e.currentTarget.style.background = "transparent";
                  }}
                >
                  <Icon size={18} />
                  {expanded && (
                    <span style={{ fontSize: 13.5, fontWeight: 500 }}>{label}</span>
                  )}
                </Link>
              );
              return (
                <li
                  key={item.id}
                  onMouseEnter={hasFlyout && flyoutKind ? () => openFlyout(flyoutKind) : undefined}
                  onMouseLeave={hasFlyout ? scheduleClose : undefined}
                >
                  {/* Tooltip só faz sentido recolhido (rótulo já aparece
                      expandido). Item com flyout dispensa tooltip — o painel já
                      diz o nome. */}
                  {hasFlyout || expanded ? (
                    linkEl
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                      <TooltipContent side="right">{label}</TooltipContent>
                    </Tooltip>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Alternador recolher/expandir — discreto, na base antes do user */}
        <div style={{ padding: "4px 8px", flexShrink: 0 }}>
          <button
            type="button"
            onClick={toggleExpanded}
            aria-label={expanded ? t("rail.collapse") : t("rail.expand")}
            className="flex items-center transition-colors"
            style={{
              height: 32,
              ...(expanded
                ? { width: "100%", padding: "0 10px", gap: 10, justifyContent: "flex-start" }
                : { width: 32, margin: "0 auto", justifyContent: "center" }),
              borderRadius: "var(--radius-pill)",
              border: "none",
              background: "transparent",
              color: "var(--text-muted)",
              cursor: "pointer",
              fontSize: 12,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
            onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
          >
            {/* Chevron duplo sutil — combina com o design do site (mesma
                linguagem visual dos botões pill com ícone outline). */}
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              style={{
                transform: expanded ? "rotate(0deg)" : "rotate(180deg)",
                transition: "transform 160ms ease",
                flexShrink: 0,
              }}
            >
              <path
                d="M10 3.5L6 8l4 4.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M6 3.5L2 8l4 4.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.4"
              />
            </svg>
            {expanded && (
              <span style={{ fontWeight: 500, color: "var(--text-muted)" }}>{t("rail.collapse")}</span>
            )}
          </button>
        </div>

        {/* User */}
        <div
          style={{
            flexShrink: 0,
            padding: "8px 8px 12px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            ...(expanded ? { justifyContent: "flex-start", paddingLeft: 12 } : { justifyContent: "center" }),
          }}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              {avatar ? (
                <img
                  src={avatar}
                  alt={name}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "var(--radius-pill)",
                    objectFit: "cover",
                    border: "1px solid var(--border)",
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "var(--radius-pill)",
                    background: "var(--bg-overlay)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 12,
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  {name.charAt(0).toUpperCase()}
                </div>
              )}
            </TooltipTrigger>
            {!expanded && (
              <TooltipContent side="right">
                {name}
                {email ? ` · ${email}` : ""}
              </TooltipContent>
            )}
          </Tooltip>
          {expanded && (
            <div className="flex flex-col" style={{ minWidth: 0 }}>
              <span
                className="truncate"
                style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary)" }}
              >
                {name}
              </span>
              {email && (
                <span
                  className="truncate"
                  style={{ fontSize: 11, color: "var(--text-muted)" }}
                >
                  {email}
                </span>
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Flyout de Configurações */}
      {flyout === "settings" && (
        <div
          onMouseEnter={() => openFlyout("settings")}
          onMouseLeave={scheduleClose}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: sidebarWidth,
            width: 216,
            background: "var(--bg-surface)",
            borderRight: "1px solid var(--border)",
            boxShadow: "8px 0 24px rgba(0,0,0,0.18)",
            padding: "14px 0",
            overflowY: "auto",
            zIndex: 45,
            animation: "slideInLeft 140ms ease-out",
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: "var(--text-primary)",
              padding: "0 16px 12px",
            }}
          >
            {t("rail.settings")}
          </div>
          <ul className="flex flex-col" style={{ gap: 2 }}>
            {SETTINGS_ITEMS.map((it, idx) => {
              if (it.kind === "section") {
                return (
                  <li
                    key={`sec-${idx}`}
                    style={{
                      fontSize: 12,
                      fontWeight: 500,
                      color: "var(--text-muted)",
                      padding: idx === 0 ? "2px 16px 6px" : "10px 16px 6px",
                    }}
                  >
                    {t(it.labelKey)}
                  </li>
                );
              }
              const itemActive = path === it.to;
              const ItemIcon = it.icon;
              return (
                <li key={it.to}>
                  <Link
                    to={it.to}
                    className="flex items-center gap-2 transition-colors"
                    style={{
                      height: 32,
                      padding: "0 16px",
                      borderRadius: 0,
                      fontSize: 13,
                      fontWeight: 500,
                      color: itemActive ? "var(--brand-400)" : "var(--text-primary)",
                      background: itemActive
                        ? "color-mix(in oklab, var(--brand-400) 10%, transparent)"
                        : "transparent",
                    }}
                    onMouseEnter={(e) => {
                      if (!itemActive) e.currentTarget.style.background = "var(--bg-overlay)";
                    }}
                    onMouseLeave={(e) => {
                      if (!itemActive) e.currentTarget.style.background = "transparent";
                    }}
                  >
                    <ItemIcon size={14} />
                    <span>{t(it.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {flyout === "redes" && (
        <div
          onMouseEnter={() => openFlyout("redes")}
          onMouseLeave={scheduleClose}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: sidebarWidth,
            width: 216,
            background: "var(--bg-surface)",
            borderRight: "1px solid var(--border)",
            boxShadow: "8px 0 24px rgba(0,0,0,0.18)",
            padding: "14px 0",
            overflowY: "auto",
            zIndex: 45,
            animation: "slideInLeft 140ms ease-out",
          }}
        >
          <div
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: "var(--text-primary)",
              padding: "0 16px 12px",
            }}
          >
            {t("rail.social")}
          </div>
          <ul className="flex flex-col" style={{ gap: 2 }}>
            {(
              [
                { labelKey: "social.posts" as const, to: "/social/posts", icon: FileText },
                { labelKey: "social.newPost" as const, to: "/social/compose", icon: Plus },
                { labelKey: "social.comments" as const, to: "/social/comments", icon: MessageCircle },
                ...(caps.comment_to_dm
                  ? [{ labelKey: "social.automations" as const, to: "/social/automations", icon: Zap }]
                  : []),
              ]
            ).map((it) => {
              const itemActive = path === it.to || (it.to !== "/social/posts" && path.startsWith(it.to));
              const postsActive = it.to === "/social/posts" && (path === "/social/posts" || path.startsWith("/social/posts/"));
              const on = it.to === "/social/posts" ? postsActive : itemActive;
              const ItemIcon = it.icon;
              return (
                <li key={it.to}>
                  <Link
                    to={it.to as any}
                    className="flex items-center gap-2 transition-colors"
                    style={{
                      height: 32,
                      padding: "0 16px",
                      borderRadius: 0,
                      fontSize: 13,
                      fontWeight: 500,
                      color: on ? "var(--brand-400)" : "var(--text-primary)",
                      background: on
                        ? "color-mix(in oklab, var(--brand-400) 10%, transparent)"
                        : "transparent",
                    }}
                    onMouseEnter={(e) => {
                      if (!on) e.currentTarget.style.background = "var(--bg-overlay)";
                    }}
                    onMouseLeave={(e) => {
                      if (!on) e.currentTarget.style.background = "transparent";
                    }}
                  >
                    <ItemIcon size={14} />
                    <span>{t(it.labelKey)}</span>
                    {it.to === "/social/comments" && commentsUnreadTotal > 0 && (
                      <span
                        aria-label={t("social.unreadCommentsAria", { n: commentsUnreadTotal })}
                        style={{
                          marginLeft: "auto",
                          minWidth: 18,
                          height: 18,
                          padding: commentsUnreadTotal > 9 ? "0 5px" : 0,
                          borderRadius: 999,
                          background: "var(--brand-400)",
                          color: "#fff",
                          fontSize: 10,
                          fontWeight: 600,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {commentsUnreadTotal > 99 ? "99+" : commentsUnreadTotal}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      </div>
    </TooltipProvider>
  );
}
