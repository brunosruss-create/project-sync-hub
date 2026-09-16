import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Share2, Settings2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { listSocialAccounts } from "@/lib/social-publishing.functions";
import { SocialMessengerSettings } from "@/features/social-compose/social-messenger-settings";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import { useLocale } from "@/i18n/locale-provider";

export const Route = createFileRoute("/_authenticated/social/accounts")({
  component: SocialAccountsPage,
});

function SocialAccountsPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const { caps } = useWorkspacePlan();
  const listFn = useServerFn(listSocialAccounts);

  const q = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listFn(),
  });

  const accounts = q.data?.accounts ?? [];
  const hasConnected = accounts.some((a: any) => a.status === "connected");

  if (!caps.publish_social) {
    return <UpgradePrompt need="publish_social" />;
  }

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
        {t("social.accountsHint")}
      </p>

      {!hasConnected && !q.isLoading && (
        <EmptyState
          icon={<Share2 size={32} style={{ color: "var(--brand-400)" }} />}
          title={t("social.emptyAccounts")}
          description={t("social.emptyAccountsBody")}
          action={{
            label: t("social.goIntegrations"),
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
