import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Share2, Settings2 } from "lucide-react";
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
    return <p style={{ fontSize: 14, color: "var(--text-muted)" }}>{PLAN_UPSELL_COPY}</p>;
  }

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
        Ice breakers e menu do Messenger. Ligar contas é em Integrações.
      </p>

      {!hasConnected && !q.isLoading && (
        <EmptyState
          icon={<Share2 size={32} style={{ color: "var(--brand-400)" }} />}
          title="Nenhuma rede conectada"
          description="Conecte Instagram, Facebook, TikTok ou YouTube em Integrações."
          action={{
            label: "Ir para Integrações",
            onClick: () => navigate({ to: "/connections" }),
          }}
        />
      )}

      {hasConnected && (
        <>
          <SocialMessengerSettings accounts={accounts} />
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
            Permissões da equipe
          </Link>
        </>
      )}
    </div>
  );
}
