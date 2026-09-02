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
} from "@/features/social-compose/social-session";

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
  const heading = /^\/social\/posts\/[^/]+$/.test(path)
    ? "Editar post"
    : path.startsWith("/social/accounts")
      ? "Menus"
      : path.startsWith("/social/permissions")
        ? "Permissões"
        : jobTitle(job);
  const accountName = connectedAccountName(accounts, channel);

  const go = (to: string, nextChannel: SocialChannel, extra?: Record<string, string>) => {
    navigate({
      to: to as any,
      search: { channel: nextChannel, ...extra } as any,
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

  const jobs = SOCIAL_JOBS.filter((j) => j.id !== "automations" || caps.comment_to_dm);

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-col" style={{ gap: 10 }}>
        <div className="flex flex-wrap" style={{ gap: 6 }}>
          {jobs.map((j) => {
            const on = j.id === job;
            return (
              <Link
                key={j.id}
                to={j.to as any}
                search={{ channel } as any}
                style={{
                  height: 32,
                  padding: "0 12px",
                  borderRadius: "var(--radius-pill)",
                  fontSize: 13,
                  fontWeight: 500,
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  color: on ? "#fff" : "var(--text-primary)",
                  background: on ? "var(--brand-400)" : "transparent",
                  border: on ? "none" : "1px solid var(--border)",
                }}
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
          {job === "automations" && path.startsWith("/social/automations") && (
            <p style={{ marginTop: 4, fontSize: 13, color: "var(--text-muted)", maxWidth: 640 }}>
              Isto não publica e não é você respondendo agora. Quando alguém comentar a palavra neste
              canal, o sistema manda a DM sozinho.
            </p>
          )}
          {job === "comments" && path.startsWith("/social/comments") && (
            <p style={{ marginTop: 4, fontSize: 13, color: "var(--text-muted)", maxWidth: 640 }}>
              Comentários do Feed deste canal. Mensagem privada continua em Conversas.
            </p>
          )}
          {job === "posts" && path === "/social/posts" && (
            <p style={{ marginTop: 4, fontSize: 13, color: "var(--text-muted)", maxWidth: 640 }}>
              Publicações deste canal. Editar e comentários abrem em telas próprias.
            </p>
          )}
        </div>
      </div>
      <Outlet />
    </div>
  );
}
