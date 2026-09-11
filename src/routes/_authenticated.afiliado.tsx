import * as React from "react";
import { Link, Outlet, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { BrandLockup } from "@/components/brand-mark";

export const Route = createFileRoute("/_authenticated/afiliado")({
  component: AffiliateLayout,
});

function AffiliateLayout() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <div className="flex min-h-screen flex-col" style={{ background: "var(--bg-base)" }}>
      <header
        className="flex items-center justify-between"
        style={{
          height: 52,
          padding: "0 20px",
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-surface)",
        }}
      >
        <BrandLockup markSize={22} wordHeight={14} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>Painel do afiliado</span>
        <div className="flex items-center" style={{ gap: 12 }}>
          <Link to="/settings/plano" style={{ fontSize: 13, color: "var(--text-muted)" }}>
            Planos
          </Link>
          <button
            type="button"
            onClick={() => {
              void signOut().then(() => navigate({ to: "/login" }));
            }}
            style={{
              fontSize: 13,
              color: "var(--text-muted)",
              background: "none",
              border: 0,
              cursor: "pointer",
            }}
          >
            Sair
          </button>
        </div>
      </header>
      <main className="flex-1" style={{ padding: 24, maxWidth: 880, margin: "0 auto", width: "100%" }}>
        <Outlet />
      </main>
    </div>
  );
}
