import * as React from "react";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listSocialAccounts } from "@/lib/social-publishing.functions";
import { parseWorkspaceCapabilities } from "@/lib/workspace-capabilities";
import { useProfile } from "@/hooks/use-profile";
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

export function SocialSessionChrome() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const rawSearch = useRouterState({ select: (s) => s.location.search });
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  const caps = parseWorkspaceCapabilities(profile?.capabilities);
  const listFn = useServerFn(listSocialAccounts);
  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });
  const accounts = accountsQ.data?.accounts ?? [];
  const searchChannel = parseSocialChannel((rawSearch as any)?.channel);
  const channel = isChannelConnected(accounts, searchChannel)
    ? searchChannel
    : firstConnectedChannel(accounts);
  const job = jobFromPath(path);
  const plan = { commentToDmPlan: caps.comment_to_dm };
  const heading = /^\/social\/posts\/[^/]+$/.test(path)
    ? "Editar post"
    : path.startsWith("/social/accounts")
      ? "Menus"
      : path.startsWith("/social/permissions")
        ? "Permissões"
        : jobTitle(job);
  const accountName = connectedAccountName(accounts, channel);
  const hint = socialJobHint(job, channel);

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

  const jobs = SOCIAL_JOBS.filter((j) => j.id !== "automations" || caps.comment_to_dm);

  const jobStyle = (on: boolean, enabled: boolean): React.CSSProperties => ({
    height: 32,
    padding: "0 12px",
    borderRadius: "var(--radius-pill)",
    fontSize: 13,
    fontWeight: 500,
    textDecoration: "none",
    display: "inline-flex",
    alignItems: "center",
    border: on && enabled ? "none" : "1px solid var(--border)",
    cursor: enabled ? "pointer" : "not-allowed",
    opacity: enabled ? 1 : 0.45,
    color: on && enabled ? "#fff" : "var(--text-primary)",
    background: on && enabled ? "var(--brand-400)" : "transparent",
  });

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-col" style={{ gap: 10 }}>
        <div className="flex flex-wrap" style={{ gap: 6 }}>
          {jobs.map((j) => {
            const enabled = isSocialJobEnabled(j.id as SocialJobId, channel, plan);
            const on = j.id === job;
            if (!enabled) {
              return (
                <span
                  key={j.id}
                  title={socialJobDisabledTitle(j.id as SocialJobId, channel, plan)}
                  style={jobStyle(on, false)}
                >
                  {j.label}
                </span>
              );
            }
            return (
              <Link
                key={j.id}
                to={j.to as any}
                search={{ channel } as any}
                style={jobStyle(on, true)}
              >
                {j.label}
              </Link>
            );
          })}
        </div>
        <div className="flex flex-wrap" style={{ gap: 6, alignItems: "center" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", marginRight: 4 }}>Canal</span>
          {SOCIAL_CHANNELS.map((ch) => {
            const connected = isChannelConnected(accounts, ch);
            const on = ch === channel;
            return (
              <button
                key={ch}
                type="button"
                disabled={!connected}
                onClick={() => go(path, ch)}
                title={connected ? CHANNEL_LABELS[ch] : "Conecte em Integrações"}
                style={{
                  height: 28,
                  padding: "0 10px",
                  borderRadius: "var(--radius-pill)",
                  fontSize: 12,
                  cursor: connected ? "pointer" : "not-allowed",
                  opacity: connected ? 1 : 0.45,
                  color: on ? "var(--brand-400)" : "var(--text-primary)",
                  background: on
                    ? "color-mix(in oklab, var(--brand-400) 12%, transparent)"
                    : "transparent",
                  border: on ? "1px solid var(--brand-400)" : "1px solid var(--border)",
                }}
              >
                {CHANNEL_LABELS[ch]}
              </button>
            );
          })}
          {!isChannelConnected(accounts, channel) && (
            <Link to="/connections" style={{ fontSize: 12, color: "var(--brand-400)" }}>
              Conectar em Integrações
            </Link>
          )}
        </div>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {heading} · {CHANNEL_LABELS[channel]}
            {accountName ? ` · ${accountName}` : ""}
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
