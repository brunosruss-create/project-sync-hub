import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import {
  listBroadcastChannels,
  listBroadcastRecipients,
  listWorkspaceBroadcasts,
  sendWorkspaceBroadcast,
} from "@/lib/zernio-broadcasts.functions";

export const Route = createFileRoute("/_authenticated/conversations/broadcast")({
  component: BroadcastPage,
  head: () => ({
    meta: [{ title: "Broadcast | ZapFlow" }],
  }),
});

const PLATFORM_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Messenger",
};

function BroadcastPage() {
  const channelsFn = useServerFn(listBroadcastChannels);
  const recipientsFn = useServerFn(listBroadcastRecipients);
  const historyFn = useServerFn(listWorkspaceBroadcasts);
  const sendFn = useServerFn(sendWorkspaceBroadcast);
  const qc = useQueryClient();

  const [accountId, setAccountId] = React.useState("");
  const [platform, setPlatform] = React.useState<"whatsapp" | "instagram" | "facebook">("instagram");
  const [name, setName] = React.useState("Envio em massa");
  const [message, setMessage] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [search, setSearch] = React.useState("");
  const [tagFilter, setTagFilter] = React.useState("");

  const channelsQ = useQuery({
    queryKey: ["broadcast-channels"],
    queryFn: () => channelsFn(),
  });
  const historyQ = useQuery({
    queryKey: ["broadcast-history"],
    queryFn: () => historyFn(),
  });

  const channels = channelsQ.data?.channels ?? [];
  React.useEffect(() => {
    if (!accountId && channels[0]?.account_id) {
      setAccountId(channels[0].account_id as string);
      setPlatform(channels[0].platform as any);
    }
  }, [accountId, channels]);

  const recQ = useQuery({
    queryKey: ["broadcast-recipients", accountId, platform, search],
    queryFn: () => recipientsFn({ data: { accountId, platform, search } }),
    enabled: Boolean(accountId),
  });

  const recipients = (recQ.data?.recipients ?? []).filter((r) =>
    tagFilter ? r.tags?.includes(tagFilter) : true,
  );
  const tags = [...new Set((recQ.data?.recipients ?? []).flatMap((r) => r.tags ?? []))].sort();

  const send = useMutation({
    mutationFn: () => {
      const chosen = (recQ.data?.recipients ?? []).filter((r) => selected.has(r.id));
      return sendFn({
        data: {
          accountId,
          platform,
          name,
          message,
          phones: chosen.filter((c) => c.kind === "phone").map((c) => c.identifier),
          contactIds: chosen.filter((c) => c.kind === "contactId").map((c) => c.id),
        },
      });
    },
    onSuccess: () => {
      toast.success("Envio iniciado.");
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["broadcast-history"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha no envio."),
  });

  if (channelsQ.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }

  if (channels.length === 0) {
    return (
      <EmptyState
        title="Nenhum canal Cloud conectado"
        description="Broadcast usa WhatsApp oficial, Instagram ou Messenger deste workspace."
        action={{
          label: "Ir para Integrações",
          onClick: () => {
            window.location.href = "/connections";
          },
        }}
      />
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 720 }}>
      <div>
        <Link to="/conversations-chat" style={{ fontSize: 12, color: "var(--brand-400)" }}>
          ← Conversas
        </Link>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginTop: 8 }}>Enviar para vários</h1>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          Mensagem em massa pela conta deste workspace. Relatórios de entrega ficam em Relatórios →
          Inbox.
        </p>
      </div>

      <Card style={{ padding: 16 }}>
        <div className="flex flex-col" style={{ gap: 12 }}>
          <label style={label}>
            Canal
            <select
              value={`${platform}:${accountId}`}
              onChange={(e) => {
                const [p, id] = e.target.value.split(":");
                setPlatform(p as any);
                setAccountId(id);
                setSelected(new Set());
              }}
              style={input}
            >
              {channels.map((c: any) => (
                <option key={c.account_id} value={`${c.platform}:${c.account_id}`}>
                  {PLATFORM_LABEL[c.platform] ?? c.platform} · {c.username || c.display_name || c.account_id}
                </option>
              ))}
            </select>
          </label>
          <label style={label}>
            Nome interno
            <input value={name} onChange={(e) => setName(e.target.value)} style={input} />
          </label>
          <label style={label}>
            Mensagem
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={5} style={input} />
          </label>
          <div className="flex flex-wrap" style={{ gap: 8 }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar destinatário"
              style={{ ...input, flex: 1, minWidth: 160 }}
            />
            {tags.length > 0 && (
              <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} style={input}>
                <option value="">Todas as tags</option>
                {tags.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {selected.size} selecionado(s) de {recipients.length}
          </div>
          <div style={{ maxHeight: 280, overflow: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            {recQ.isLoading ? (
              <p style={{ padding: 12, fontSize: 13, color: "var(--text-muted)" }}>Carregando lista…</p>
            ) : recipients.length === 0 ? (
              <p style={{ padding: 12, fontSize: 13, color: "var(--text-muted)" }}>Ninguém nesta lista.</p>
            ) : (
              recipients.map((r) => (
                <label
                  key={r.id}
                  className="flex items-center"
                  style={{
                    gap: 8,
                    padding: "8px 10px",
                    borderBottom: "1px solid var(--border)",
                    fontSize: 13,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(r.id)}
                    onChange={() => {
                      setSelected((prev) => {
                        const n = new Set(prev);
                        if (n.has(r.id)) n.delete(r.id);
                        else n.add(r.id);
                        return n;
                      });
                    }}
                  />
                  <span style={{ fontWeight: 500 }}>{r.name}</span>
                  <span style={{ color: "var(--text-muted)" }}>{r.identifier}</span>
                </label>
              ))
            )}
          </div>
          <button
            type="button"
            disabled={send.isPending || !message.trim() || selected.size === 0}
            onClick={() => send.mutate()}
            style={primary}
          >
            {send.isPending ? "Enviando…" : "Enviar agora"}
          </button>
        </div>
      </Card>

      <div>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Histórico</h2>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
          Entregue / lido / falhou também em{" "}
          <Link to="/reports" search={{ tab: "inbox", period: "7d" }} style={{ color: "var(--brand-400)" }}>
            Relatórios → Inbox
          </Link>
          .
        </p>
        <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
          {(historyQ.data?.broadcasts ?? []).length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhum envio ainda.</p>
          ) : (
            (historyQ.data?.broadcasts ?? []).map((b: any) => (
              <Card key={b.id} style={{ padding: 12 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{b.name}</div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                  {PLATFORM_LABEL[b.platform] ?? b.platform} · {b.status}
                  {b.sent != null ? ` · enviadas ${b.sent}` : ""}
                  {b.failed != null ? ` · falhas ${b.failed}` : ""}
                </div>
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 };
const input: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "8px 10px",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
  fontSize: 13,
};
const primary: React.CSSProperties = {
  height: 36,
  borderRadius: "var(--radius-pill)",
  border: "none",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};
