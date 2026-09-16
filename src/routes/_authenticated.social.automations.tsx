import * as React from "react";
import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import {
  listCommentAutomations,
  toggleCommentAutomation,
} from "@/lib/comment-automations.functions";
import { NewCommentAutomationWizard } from "@/features/social-compose/new-comment-automation-wizard";
import { CHANNEL_LABELS, parseSocialChannel } from "@/features/social-compose/social-session";
import { channelCapabilities } from "@/features/social-compose/social-channel-capabilities";
import { useLocale } from "@/i18n/locale-provider";

export const Route = createFileRoute("/_authenticated/social/automations")({
  component: SocialAutomationsPage,
});

const STATUS_VARIANT: Record<string, "success" | "warning" | "danger" | "neutral" | "info"> = {
  active: "success",
  pending: "info",
  paused: "neutral",
  failed: "danger",
};

function SocialAutomationsPage() {
  const { t } = useLocale();
  const search = useRouterState({ select: (s) => s.location.search }) as {
    channel?: string;
    postId?: string;
  };
  const channel = parseSocialChannel(search.channel);
  const { caps } = useWorkspacePlan();
  const listFn = useServerFn(listCommentAutomations);
  const toggleFn = useServerFn(toggleCommentAutomation);
  const qc = useQueryClient();
  const [wizard, setWizard] = React.useState(Boolean(search.postId));

  const q = useQuery({
    queryKey: ["comment-automations"],
    queryFn: () => listFn(),
    enabled: caps.comment_to_dm,
  });

  const toggle = useMutation({
    mutationFn: (p: { id: string; active: boolean }) => toggleFn({ data: p }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["comment-automations"] }),
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  if (!caps.comment_to_dm) {
    return <UpgradePrompt need="comment_to_dm" />;
  }

  if (!channelCapabilities(channel).commentToDmAutomation) {
    return (
      <EmptyState
        title={t("social.noAutoOn", { channel: CHANNEL_LABELS[channel] })}
        description={t("social.commentToDmOnly")}
      />
    );
  }

  const rows = (q.data?.automations ?? []).filter((r: any) => (r.platform ?? "instagram") === channel);
  const locked = channel as "instagram" | "facebook";

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex justify-end">
        <button type="button" onClick={() => setWizard((v) => !v)} style={primary}>
          {wizard ? t("common.close") : t("social.newRule")}
        </button>
      </div>

      {wizard && (
        <Card style={{ padding: 16 }}>
          <NewCommentAutomationWizard
            platform={locked}
            initialPostId={search.postId}
            onDone={() => setWizard(false)}
          />
        </Card>
      )}

      {rows.length === 0 && !wizard ? (
        <EmptyState
          title={t("social.noRuleOn", { channel: CHANNEL_LABELS[channel] })}
          description={t("social.commentToDmDefine")}
          action={{
            label: t("social.newRule"),
            onClick: () => setWizard(true),
          }}
        />
      ) : (
        <div className="flex flex-col" style={{ gap: 10 }}>
          {rows.map((r: any) => (
            <Card key={r.id} style={{ padding: 16 }}>
              <div className="flex items-start justify-between" style={{ gap: 12 }}>
                <div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {CHANNEL_LABELS[channel]} · {r.trigger === "story_reply" ? t("social.storyReply") : t("social.commentOnPost")}
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{t("social.word", { keyword: r.keyword })}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {t("social.appliesTo", { post: r.post_preview || t("social.anyPost") })}
                  </div>
                  <div style={{ fontSize: 12, marginTop: 8 }}>{t("social.autoDmLabel", { msg: r.dm_message })}</div>
                  {r.error_message && (
                    <div style={{ fontSize: 12, color: "#B45309", marginTop: 6 }}>{r.error_message}</div>
                  )}
                </div>
                <div className="flex flex-col items-end" style={{ gap: 8 }}>
                  <Badge variant={STATUS_VARIANT[r.status] ?? "neutral"}>
                    {r.status === "pending"
                      ? t("social.pendingPublish")
                      : r.status === "active"
                        ? t("social.autoOn")
                        : r.status === "paused"
                          ? t("social.autoOff")
                          : r.status === "failed"
                            ? t("social.statusFailed")
                            : r.status}
                  </Badge>
                  {r.status === "active" && (
                    <button type="button" onClick={() => toggle.mutate({ id: r.id, active: false })} style={ghost}>
                      {t("social.pause")}
                    </button>
                  )}
                  {(r.status === "paused" || r.status === "failed") && (
                    <button type="button" onClick={() => toggle.mutate({ id: r.id, active: true })} style={ghost}>
                      {t("social.resume")}
                    </button>
                  )}
                  <Link
                    to="/social/posts"
                    search={{ channel } as any}
                    style={{ fontSize: 12, color: "var(--brand-400)" }}
                  >
                    {t("social.postsThisChannel")}
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

const ghost: React.CSSProperties = {
  height: 28,
  padding: "0 10px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border)",
  background: "transparent",
  fontSize: 12,
  cursor: "pointer",
  color: "var(--text-primary)",
};

const primary: React.CSSProperties = {
  height: 32,
  padding: "0 14px",
  borderRadius: "var(--radius-pill)",
  border: "none",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};
