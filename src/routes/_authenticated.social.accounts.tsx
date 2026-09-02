import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Share2, FileText, Settings2, Zap } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { listSocialAccounts } from "@/lib/social-publishing.functions";
import { SocialMessengerSettings } from "@/features/social-compose/social-messenger-settings";
import { PLAN_UPSELL_COPY, parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/social/accounts")({
  component: SocialAccountsPage,
});

function SocialAccountsPage() {
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  const caps = parseWorkspaceCapabilities(profile?.capabilities);
  const listFn = useServerFn(listSocialAccounts);

  const q = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listFn(),
  });

  const accounts = q.data?.accounts ?? [];
  const hasConnected = accounts.some((a: any) => a.status === "connected");

  if (!caps.publish_social) {
    return (
      <div className="flex flex-col" style={{ gap: 16, maxWidth: 520 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600 }}>Publicações</h1>
        <p style={{ fontSize: 14, color: "var(--text-muted)" }}>{PLAN_UPSELL_COPY}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-wrap items-center justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            Publicações
          </h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            Hub das redes. Os posts ficam em Meus Posts; comentário → DM fica em Automações.
          </p>
        </div>
        <div className="flex items-center" style={{ gap: 6 }}>
          <Link
            to="/social/posts"
            className="inline-flex items-center"
            style={{
              gap: 6,
              height: 32,
              padding: "0 14px",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border-strong)",
              background: "transparent",
              color: "var(--text-primary)",
              fontSize: 13,
              fontWeight: 500,
              textDecoration: "none",
            }}
          >
            <FileText size={14} />
            Meus Posts
          </Link>
          {caps.comment_to_dm && (
            <Link
              to={"/social/automations" as any}
              className="inline-flex items-center"
              style={{
                gap: 6,
                height: 32,
                padding: "0 14px",
                borderRadius: "var(--radius-pill)",
                border: "1px solid var(--border-strong)",
                background: "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontWeight: 500,
                textDecoration: "none",
              }}
            >
              <Zap size={14} />
              Automações
            </Link>
          )}
          <Link
            to="/social/compose"
            className="btn-primary"
            style={{ textDecoration: "none" }}
          >
            <Plus size={14} />
            Novo Post
          </Link>
        </div>
      </div>

      {!hasConnected && !q.isLoading && (
        <EmptyState
          icon={<Share2 size={32} style={{ color: "var(--brand-400)" }} />}
          title="Nenhuma rede conectada"
          description="Conecte Instagram, Facebook, TikTok ou YouTube em Integrações para criar e agendar posts."
          action={{
            label: "Ir para Integrações",
            onClick: () => navigate({ to: "/connections" }),
          }}
        />
      )}

      {hasConnected && (
        <>
          <SocialMessengerSettings accounts={accounts} />
          <div style={{ marginTop: 8 }}>
            <Link
              to="/social/permissions"
              className="inline-flex items-center"
              style={{
                gap: 6,
                fontSize: 12,
                color: "var(--text-muted)",
                textDecoration: "none",
              }}
            >
              <Settings2 size={14} />
              Configurar permissões da equipe
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
