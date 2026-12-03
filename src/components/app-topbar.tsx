import * as React from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Moon, Sun, LogOut, Search } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import { MobileSidebarTrigger } from "@/components/mobile-sidebar";
import { SupportNotifyBell } from "@/features/support/support-notify-bell";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

const TITLE_KEYS: Record<string, MessageKey> = {
  dashboard: "chrome.titles.dashboard",
  inbox: "chrome.titles.inbox",
  "conversations-chat": "chrome.titles.conversationsChat",
  broadcast: "chrome.titles.broadcast",
  contacts: "chrome.titles.contacts",
  reports: "chrome.titles.reports",
  schedule: "chrome.titles.schedule",
  services: "chrome.titles.services",
  sales: "chrome.titles.sales",
  "ai-agent": "chrome.titles.aiAgent",
  settings: "chrome.titles.settings",
  "super-admin": "chrome.titles.superAdmin",
  profile: "chrome.titles.profile",
  workspace: "chrome.titles.workspace",
  knowledge: "chrome.titles.knowledge",
  team: "chrome.titles.team",
  departments: "chrome.titles.departments",
  whatsapp: "chrome.titles.whatsapp",
  billing: "chrome.titles.billing",
  plano: "chrome.titles.plano",
  checkout: "chrome.titles.checkout",
  suporte: "chrome.titles.suporte",
  health: "chrome.titles.health",
  users: "chrome.titles.users",
  workspaces: "chrome.titles.workspaces",
  messages: "chrome.titles.messages",
  "quick-replies": "chrome.titles.quickReplies",
  professionals: "chrome.titles.professionals",
  ia: "chrome.titles.ia",
  social: "chrome.titles.social",
  posts: "chrome.titles.posts",
  compose: "chrome.titles.compose",
  comments: "chrome.titles.comments",
  automations: "chrome.titles.automations",
  connections: "chrome.titles.connections",
  accounts: "chrome.titles.accounts",
};

export function AppTopbar() {
  const { t } = useLocale();
  const { theme, toggle } = useTheme();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });

  const segments = path.split("/").filter(Boolean);
  /**
   * A tela de Conversas monta o próprio cabeçalho: o título fica sobre a lista
   * e as ações (buscar/tema/sair) na linha do contato, como no WhatsApp Web.
   * Manter esta barra ali criaria uma fileira quase vazia por cima de tudo.
   * Só o desktop — no mobile ela ainda carrega o botão do menu.
   */
  const ownHeader = segments.length === 1 && segments[0] === "conversations-chat";

  // Per-page <title>
  React.useEffect(() => {
    const last = segments[segments.length - 1] ?? "";
    const key = TITLE_KEYS[last];
    const label = key ? t(key) : last.charAt(0).toUpperCase() + last.slice(1);
    document.title = label ? `${label} | chatzen` : "chatzen";
  }, [path, segments, t]);

  const openPalette = () =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }));

  if (ownHeader) {
    // No mobile o gatilho do menu ainda precisa de um lugar; no desktop a
    // barra desaparece por completo.
    return (
      <header
        className="md:hidden flex items-center"
        style={{
          height: 48,
          padding: "0 12px",
          background: "var(--bg-surface)",
          borderBottom: "1px solid var(--border)",
        }}
      >
        <MobileSidebarTrigger />
      </header>
    );
  }

  return (
    <header
      className="flex items-center justify-between"
      style={{
        height: 48,
        padding: "0 12px",
        background: "var(--bg-surface)",
        borderBottom: "1px solid var(--border)",
        gap: 8,
      }}
    >
      <div className="flex items-center" style={{ gap: 4, minWidth: 0 }}>
        <MobileSidebarTrigger />
        <nav className="flex items-center gap-1 min-w-0" style={{ fontSize: 13 }}>
        {segments.map((s, i) => (
          <React.Fragment key={i}>
            {i > 0 && (
              <span style={{ color: "var(--text-muted)" }}>/</span>
            )}
            <span
              style={{
                color: i === segments.length - 1 ? "var(--text-primary)" : "var(--text-muted)",
              }}
            >
              {TITLE_KEYS[s] ? t(TITLE_KEYS[s]) : s.charAt(0).toUpperCase() + s.slice(1)}
            </span>
          </React.Fragment>
        ))}
        </nav>
      </div>

      <div className="flex items-center" style={{ gap: 4 }}>
        <button
          type="button"
          onClick={openPalette}
          aria-label={t("common.searchCmdK")}
          className="hidden sm:inline-flex items-center transition-colors"
          style={{
            height: 32,
            padding: "0 10px",
            gap: 8,
            borderRadius: "var(--radius-control)",
            border: "1px solid var(--border)",
            color: "var(--text-muted)",
            background: "transparent",
            fontSize: 12,
          }}
        >
          <Search size={14} />
          <span>{t("common.search")}</span>
          <kbd style={{ fontSize: 10, padding: "1px 5px", border: "1px solid var(--border)", borderRadius: 3 }}>
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          onClick={openPalette}
          aria-label={t("common.search")}
          className="sm:hidden inline-flex items-center justify-center"
          style={{ width: 32, height: 32, borderRadius: "var(--radius-pill)", color: "var(--text-muted)", background: "transparent" }}
        >
          <Search size={16} />
        </button>
        {!path.startsWith("/super-admin") && <SupportNotifyBell />}
        <button
          type="button"
          onClick={toggle}
          aria-label={t("common.theme")}
          className="inline-flex items-center justify-center transition-colors"
          style={{
            width: 32,
            height: 32,
            borderRadius: "var(--radius-pill)",
            color: "var(--text-muted)",
            background: "transparent",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          type="button"
          aria-label={t("common.logout")}
          onClick={async () => {
            await signOut();
            navigate({ to: "/login" });
          }}
          className="inline-flex items-center justify-center transition-colors"
          style={{
            width: 32,
            height: 32,
            borderRadius: "var(--radius-pill)",
            color: "var(--text-muted)",
            background: "transparent",
          }}
          onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-overlay)")}
          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
        >
          <LogOut size={16} />
        </button>
      </div>
    </header>
  );
}
