import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { ManagerOnly } from "@/components/manager-only";
import {
  getPublishingPermissionsConfig,
  updatePublishingPermissions,
} from "@/lib/social-permissions.server";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

export const Route = createFileRoute("/_authenticated/social/permissions" )({
  component: () => (
    <ManagerOnly>
      <SocialPermissionsPage />
    </ManagerOnly>
  ),
});

const ACTION_KEYS: Record<string, MessageKey> = {
  create_edit_draft: "social.createEditDraft",
  connect_account: "social.connectDisconnect",
  schedule: "social.schedulePosts",
  publish_now: "social.publishImmediately",
};

const ACTIONS = ["create_edit_draft", "connect_account", "schedule", "publish_now"] as const;

function SocialPermissionsPage() {
  const { t } = useLocale();
  const qc = useQueryClient();
  const getFn = useServerFn(getPublishingPermissionsConfig);
  const updateFn = useServerFn(updatePublishingPermissions);

  const q = useQuery({
    queryKey: ["social-permissions"],
    queryFn: () => getFn(),
  });

  const defaults = q.data?.defaults ?? { manager: {}, agent: {} };
  const overrides = q.data?.overrides ?? [];

  // Estado local para edição dos overrides de papel
  const roleAgent = overrides.find((o: any) => o.scope === "role" && o.role === "agent");
  const [agentPerms, setAgentPerms] = React.useState<Record<string, boolean> | null>(null);

  React.useEffect(() => {
    if (roleAgent) {
      setAgentPerms({
        create_edit_draft: roleAgent.create_edit_draft,
        connect_account: roleAgent.connect_account,
        schedule: roleAgent.schedule,
        publish_now: roleAgent.publish_now,
      });
    } else {
      setAgentPerms((defaults as any).agent ?? { create_edit_draft: true, connect_account: false, schedule: false, publish_now: false });
    }
  }, [q.data]);

  const saveAgentPerms = async () => {
    if (!agentPerms) return;
    try {
      await updateFn({
        data: {
          scope: "role",
          targetId: "agent",
          permissions: agentPerms as any,
        },
      });
      toast.success(t("social.permissionsUpdated"));
      qc.invalidateQueries({ queryKey: ["social-permissions"] });
    } catch (e: any) {
      toast.error(e?.message ?? t("content.saveFail"));
    }
  };

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
          {t("social.publishPerms")}
        </h1>
        <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
          {t("social.publishPermsHint")}
        </p>
      </div>

      <Card style={{ padding: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{t("social.managers")}</div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
          {t("social.managersHint")}
        </p>
        <div className="flex flex-wrap" style={{ gap: 8 }}>
          {ACTIONS.map((a) => (
            <span
              key={a}
              style={{
                fontSize: 12,
                padding: "4px 10px",
                borderRadius: "var(--radius-pill)",
                background: "color-mix(in oklab, var(--success) 14%, transparent)",
                color: "var(--success)",
                fontWeight: 500,
              }}
            >
              ✓ {t(ACTION_KEYS[a])}
            </span>
          ))}
        </div>
      </Card>

      <Card style={{ padding: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>{t("social.agents")}</div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>
          {t("social.agentsHint")}
        </p>
        {agentPerms && (
          <div className="flex flex-col" style={{ gap: 10 }}>
            {ACTIONS.map((a) => (
              <label key={a} className="flex items-center" style={{ gap: 10, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!agentPerms[a]}
                  onChange={(e) => setAgentPerms((prev) => prev ? { ...prev, [a]: e.target.checked } : prev)}
                />
                <span style={{ fontSize: 13 }}>{t(ACTION_KEYS[a])}</span>
              </label>
            ))}
            <button
              type="button"
              onClick={saveAgentPerms}
              className="btn-primary"
              style={{ alignSelf: "flex-start", marginTop: 8 }}
            >
              {t("social.savePerms")}
            </button>
          </div>
        )}
      </Card>
    </div>
  );
}


