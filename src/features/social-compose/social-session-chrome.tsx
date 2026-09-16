import * as React from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Image, MessageSquare, Plus, Zap } from "lucide-react";
import { listSocialAccounts } from "@/lib/social-publishing.functions";
import { countSocialCommentsUnread } from "@/lib/social-comments.functions";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradePrompt } from "@/features/settings/upgrade-cta";
import {
  CHANNEL_LABELS,
  SOCIAL_CHANNELS,
  SOCIAL_JOBS,
  connectedAccountName,
  firstConnectedChannel,
  isChannelConnected,
  jobFromPath,
  jobTitle,
  parseSocialChannel,
  type SocialChannel,
  type SocialJobId,
} from "@/features/social-compose/social-session";
import {
  isSocialJobEnabled,
  socialJobDisabledTitle,
  socialJobHint,
} from "@/features/social-compose/social-channel-capabilities";
import { useLocale } from "@/i18n/locale-provider";

const JOB_ICONS = {
  posts: Image,
  comments: MessageSquare,
  automations: Zap,
} as const;

export function SocialSessionChrome() {
  const { t, locale } = useLocale();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const rawSearch = useRouterState({ select: (s) => s.location.search });
  const navigate = useNavigate();
  const { caps } = useWorkspacePlan();
  const listFn = useServerFn(listSocialAccounts);
  const unreadFn = useServerFn(countSocialCommentsUnread);
  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
    enabled: caps.publish_social,
  });
  const unreadQ = useQuery({
    queryKey: ["social-comments-unread"],
    queryFn: () => unreadFn(),
    staleTime: 30_000,
    enabled: caps.publish_social,
    refetchOnWindowFocus: true,
  });
  const unreadByChannel = unreadQ.data?.byPlatform;
  const accounts = accountsQ.data?.accounts ?? [];
  const searchChannel = parseSocialChannel((rawSearch as any)?.channel);
  const channel = isChannelConnected(accounts, searchChannel)
    ? searchChannel
    : firstConnectedChannel(accounts);
  const job = jobFromPath(path);
  const plan = { commentToDmPlan: caps.comment_to_dm };
  const heading = /^\/social\/posts\/[^/]+$/.test(path)
    ? t("social.editPost")
    : path.startsWith("/social/accounts")
      ? t("social.menus")
      : path.startsWith("/social/permissions")
        ? t("social.permissions")
        : job === "posts"
          ? t("social.publications")
          : jobTitle(job, locale);
  const accountName = connectedAccountName(accounts, channel);
  const hint = socialJobHint(job, channel, locale);
  // Canal só faz sentido onde o conteúdo é por-rede (Comentários, Automações).
  // Em Posts a lista é única; no Novo post a escolha de redes é multi-seleção
  // dentro da própria tela, então não há aba Canal aqui.
  const showChannels = job !== "posts" && job !== "compose";

  const go = (to: string, nextChannel: SocialChannel) => {
    const nextJob = jobFromPath(to);
    const dest =
      isSocialJobEnabled(nextJob, nextChannel, plan) ? to : "/social/posts";
    navigate({
      to: dest as any,
      search: { channel: nextChannel } as any,
    });
  };

  React.useEffect(() => {
    if (!accountsQ.data) return;
    const current = (rawSearch as { channel?: string }).channel;
    if (current === channel) return;
    navigate({
      to: path as any,
      search: { ...(rawSearch as object), channel } as any,
      replace: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountsQ.data, channel, path, (rawSearch as { channel?: string }).channel]);

  React.useEffect(() => {
    if (!accountsQ.data) return;
    if (path.startsWith("/social/accounts") || path.startsWith("/social/permissions")) return;
    if (isSocialJobEnabled(job, channel, plan)) return;
    navigate({
      to: "/social/posts" as any,
      search: { ...(rawSearch as object), channel } as any,
      replace: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountsQ.data, job, channel, caps.comment_to_dm, path]);

  if (!caps.publish_social) {
    return <UpgradePrompt need="publish_social" />;
  }

  const jobs = SOCIAL_JOBS.filter((j) => j.id !== "compose").filter(
    (j) => j.id !== "automations" || caps.comment_to_dm,
  );

  const jobTabStyle = (on: boolean, enabled: boolean): React.CSSProperties => ({
    gap: 6,
    height: 36,
    padding: "0 12px",
    fontSize: 13,
    fontWeight: 500,
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    whiteSpace: "nowrap",
    background: "transparent",
    border: "none",
    borderBottom: on && enabled ? "2px solid var(--brand-400)" : "2px solid transparent",
    cursor: enabled ? "pointer" : "not-allowed",
    opacity: enabled ? 1 : 0.45,
    color: on && enabled ? "var(--brand-400)" : "var(--text-muted)",
  });

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-col" style={{ gap: 16 }}>
        <div className="flex items-end justify-between" style={{ gap: 12, flexWrap: "wrap" }}>
        <div
          className="flex min-w-0 flex-1"
          role="tablist"
          style={{ borderBottom: "1px solid var(--border)", gap: 4, overflowX: "auto" }}
        >
          {jobs.map((j) => {
            const enabled = isSocialJobEnabled(j.id as SocialJobId, channel, plan);
            const on = j.id === job;
            const Icon = JOB_ICONS[j.id as keyof typeof JOB_ICONS];
            if (!enabled) {
              return (
                <span
                  key={j.id}
                  title={socialJobDisabledTitle(j.id as SocialJobId, channel, plan, locale)}
                  style={jobTabStyle(on, false)}
                >
                  {Icon ? <Icon size={14} /> : null}
                  {j.id === "posts"
                    ? t("social.posts")
                    : j.id === "compose"
                      ? t("social.composeNew")
                      : j.id === "comments"
                        ? t("social.comments")
                        : t("social.automations")}
                </span>
              );
            }
            return (
              <Link
                key={j.id}
                to={j.to as any}
                search={{ channel } as any}
                role="tab"
                aria-selected={on}
                style={jobTabStyle(on, true)}
              >
                {Icon ? <Icon size={14} /> : null}
                {j.id === "posts"
                  ? t("social.posts")
                  : j.id === "compose"
                    ? t("social.composeNew")
                    : j.id === "comments"
                      ? t("social.comments")
                      : t("social.automations")}
                {j.id === "comments" && (unreadQ.data?.total ?? 0) > 0 ? (
                  <span style={{ fontSize: 11, fontWeight: 600 }}>
                    {unreadQ.data!.total > 99 ? "99+" : unreadQ.data!.total}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
        <Link
          to="/social/compose"
          search={{ channel } as any}
          className="inline-flex items-center"
          style={{
            gap: 6,
            height: 32,
            padding: "0 14px",
            marginBottom: 2,
            borderRadius: "var(--radius-pill)",
            border: job === "compose" ? "none" : "1px solid var(--border-strong)",
            background: job === "compose" ? "var(--brand-400)" : "transparent",
            color: job === "compose" ? "#fff" : "var(--text-primary)",
            fontSize: 13,
            fontWeight: 500,
            textDecoration: "none",
            flexShrink: 0,
            whiteSpace: "nowrap",
          }}
        >
          <Plus size={14} />
          {t("social.newPost")}
        </Link>
        </div>
        {showChannels && (
        <div className="flex flex-wrap" style={{ gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)", marginRight: 4 }}>{t("social.channel")}</span>
          {SOCIAL_CHANNELS.map((ch) => {
            const connected = isChannelConnected(accounts, ch);
            const on = ch === channel;
            const channelUnread =
              ch === "instagram" || ch === "facebook" || ch === "youtube"
                ? (unreadByChannel?.[ch] ?? 0)
                : 0;
            return (
              <button
                key={ch}
                type="button"
                disabled={!connected}
                onClick={() => go(path, ch)}
                title={connected ? CHANNEL_LABELS[ch] : t("social.connectInChannels")}
                style={{
                  height: 32,
                  padding: "0 8px",
                  fontSize: 12,
                  fontWeight: 500,
                  background: "transparent",
                  border: "none",
                  borderBottom: on && connected ? "2px solid var(--brand-400)" : "2px solid transparent",
                  cursor: connected ? "pointer" : "not-allowed",
                  opacity: connected ? 1 : 0.45,
                  color: on && connected ? "var(--brand-400)" : "var(--text-muted)",
                  whiteSpace: "nowrap",
                }}
              >
                {CHANNEL_LABELS[ch]}
                {job === "comments" && channelUnread > 0 ? (
                  <span style={{ marginLeft: 4, fontSize: 11, fontWeight: 600 }}>
                    {channelUnread}
                  </span>
                ) : null}
              </button>
            );
          })}
          {!isChannelConnected(accounts, channel) && (
            <Link to="/connections" style={{ fontSize: 12, color: "var(--brand-400)" }}>
              Conectar em Integrações
            </Link>
          )}
        </div>
        )}
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {heading}
            {showChannels ? ` · ${CHANNEL_LABELS[channel]}` : ""}
            {showChannels && accountName ? ` · ${accountName}` : ""}
          </h1>
          {hint && path.startsWith("/social/accounts") === false && path.startsWith("/social/permissions") === false && (
            <p style={{ marginTop: 4, fontSize: 13, color: "var(--text-muted)", maxWidth: 640 }}>
              {hint}
            </p>
          )}
        </div>
      </div>
      <Outlet />
    </div>
  );
}
