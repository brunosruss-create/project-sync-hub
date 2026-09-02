import * as React from "react";
import { Link, useRouterState } from "@tanstack/react-router";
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
  X,
  Menu,
  Plug,
  Share2,
} from "lucide-react";
import { useRole } from "@/hooks/use-role";
import { BrandLockup } from "@/components/brand-mark";

type NavItem = {
  label: string;
  to: string;
  icon: React.ComponentType<{ size?: number }>;
  agentVisible: boolean;
};

const ALL_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard, agentVisible: false },
  { label: "Conversas", to: "/conversations-chat", icon: MessageSquare, agentVisible: true },
  { label: "Kanban", to: "/inbox", icon: Columns3, agentVisible: true },
  { label: "Agenda", to: "/schedule", icon: Calendar, agentVisible: true },
  { label: "Serviços", to: "/services", icon: Tag, agentVisible: false },
  { label: "Clientes", to: "/contacts", icon: Users, agentVisible: true },
  { label: "Integrações", to: "/connections", icon: Plug, agentVisible: false },
  { label: "Redes", to: "/social/posts", icon: Share2, agentVisible: true },
  { label: "Relatórios", to: "/reports", icon: BarChart3, agentVisible: false },
  { label: "Configurações", to: "/settings/profile", icon: Settings, agentVisible: true },
  { label: "Super Admin", to: "/super-admin/workspaces", icon: Shield, agentVisible: false },
];

export function MobileSidebarTrigger() {
  const [open, setOpen] = React.useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const { isAgent } = useRole();
  const items = isAgent ? ALL_ITEMS.filter((i) => i.agentVisible) : ALL_ITEMS;

  React.useEffect(() => {
    setOpen(false);
  }, [path]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label="Abrir menu"
        onClick={() => setOpen(true)}
        className="md:hidden inline-flex items-center justify-center"
        style={{
          width: 32,
          height: 32,
          borderRadius: "var(--radius-pill)",
          color: "var(--text-primary)",
          background: "transparent",
        }}
      >
        <Menu size={18} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação"
          className="md:hidden fixed inset-0 z-50"
          style={{ background: "rgba(0,0,0,0.55)" }}
          onClick={() => setOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 260,
              height: "100%",
              background: "var(--bg-surface)",
              borderRight: "1px solid var(--border)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              className="flex items-center justify-between"
              style={{ height: 48, padding: "0 12px", borderBottom: "1px solid var(--border)" }}
            >
              <span style={{ color: "var(--text-primary)" }}>
                <BrandLockup markSize={22} wordHeight={14} />
              </span>
              <button
                type="button"
                aria-label="Fechar menu"
                onClick={() => setOpen(false)}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "var(--radius-pill)",
                  background: "transparent",
                  color: "var(--text-muted)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            </div>
            <nav style={{ flex: 1, padding: 8, overflowY: "auto" }}>
              <ul style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {items.map((item) => {
                  const active =
                    item.to === "/dashboard"
                      ? path === "/dashboard"
                      : item.to === "/social/posts"
                        ? path.startsWith("/social")
                        : path.startsWith(item.to);
                  const Icon = item.icon;
                  return (
                    <li key={item.label}>
                      <Link
                        to={item.to}
                        className="flex items-center gap-2"
                        style={{
                          height: 36,
                          padding: "0 10px",
                          borderRadius: "var(--radius-control)",
                          fontSize: 14,
                          color: active ? "var(--brand-400)" : "var(--text-primary)",
                          background: active
                            ? "color-mix(in oklab, var(--brand-400) 10%, transparent)"
                            : "transparent",
                        }}
                      >
                        <Icon size={16} />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </aside>
        </div>
      )}
    </>
  );
}
