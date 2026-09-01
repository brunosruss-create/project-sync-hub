import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  getCommentAutomationPickerContext,
  listCommentAutomationPickerPosts,
  syncExternalInstagramPosts,
  type PickerPost,
} from "@/lib/comment-automation-picker.functions";
import { upsertCommentAutomation } from "@/lib/comment-automations.functions";
import { isInstagramPermalink } from "@/lib/instagram-permalink";

const REFRESH_MS = 15_000;

export function NewCommentAutomationWizard({ onDone }: { onDone: () => void }) {
  const ctxFn = useServerFn(getCommentAutomationPickerContext);
  const listFn = useServerFn(listCommentAutomationPickerPosts);
  const syncFn = useServerFn(syncExternalInstagramPosts);
  const upsertFn = useServerFn(upsertCommentAutomation);
  const qc = useQueryClient();

  const [tab, setTab] = React.useState<"local" | "external">("local");
  const [selected, setSelected] = React.useState<PickerPost | null>(null);
  const [keyword, setKeyword] = React.useState("");
  const [dm, setDm] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [refreshLocked, setRefreshLocked] = React.useState(false);

  React.useEffect(() => {
    if (!refreshLocked) return;
    const t = window.setTimeout(() => setRefreshLocked(false), REFRESH_MS);
    return () => window.clearTimeout(t);
  }, [refreshLocked]);

  const ctx = useQuery({
    queryKey: ["comment-automation-picker-ctx"],
    queryFn: () => ctxFn(),
  });

  const list = useQuery({
    queryKey: ["comment-automation-picker", tab],
    queryFn: () => listFn({ data: { tab } }),
    enabled: Boolean(ctx.data?.connected),
  });

  const sync = useMutation({
    mutationFn: (u?: string) => syncFn({ data: u ? { url: u } : {} }),
    onSuccess: () => {
      setRefreshLocked(true);
      qc.invalidateQueries({ queryKey: ["comment-automation-picker"] });
      toast.success("Lista atualizada.");
    },
    onError: (e: any) => toast.error(e?.message ?? "Não deu para atualizar agora."),
  });

  const save = useMutation({
    mutationFn: () => {
      if (!selected) throw new Error("Escolha um post.");
      return upsertFn({
        data: {
          postId: selected.postId ?? undefined,
          platformPostId: selected.platformPostId,
          captionPreview: selected.caption || undefined,
          keyword: keyword.trim(),
          dmMessage: dm.trim(),
        },
      });
    },
    onSuccess: () => {
      toast.success("Automação ligada.");
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
      onDone();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao ligar."),
  });

  const cooling = refreshLocked;

  if (ctx.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando…</p>;
  }

  if (!ctx.data?.connected) {
    return (
      <div style={{ fontSize: 14, color: "var(--text-muted)" }}>
        Conecte o Instagram em{" "}
        <Link to="/connections" style={{ color: "var(--brand-400)" }}>
          Integrações
        </Link>{" "}
        para escolher um post.
      </div>
    );
  }

  if (selected) {
    return (
      <div className="flex flex-col" style={{ gap: 12 }}>
        <button type="button" onClick={() => setSelected(null)} style={ghost}>
          ← Trocar post
        </button>
        <div className="flex" style={{ gap: 10, alignItems: "center" }}>
          <Thumb url={selected.thumbnailUrl} />
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            {selected.caption || "Sem legenda"}
          </div>
        </div>
        <label style={label}>
          Palavra no comentário
          <input value={keyword} onChange={(e) => setKeyword(e.target.value)} style={input} />
        </label>
        <label style={label}>
          Texto da DM
          <textarea value={dm} onChange={(e) => setDm(e.target.value)} rows={4} style={input} />
        </label>
        <button
          type="button"
          disabled={save.isPending || !keyword.trim() || !dm.trim()}
          onClick={() => save.mutate()}
          style={primary}
        >
          {save.isPending ? "Ligando…" : "Ligar"}
        </button>
      </div>
    );
  }

  const posts = list.data?.posts ?? [];

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
        Conta: {ctx.data.accountName || "Instagram"}
      </p>
      <div className="flex" style={{ gap: 6 }}>
        <button type="button" onClick={() => setTab("local")} style={tab === "local" ? tabOn : tabOff}>
          Deste app
        </button>
        <button
          type="button"
          onClick={() => setTab("external")}
          style={tab === "external" ? tabOn : tabOff}
        >
          Já no Instagram
        </button>
      </div>

      {tab === "external" && (
        <div className="flex flex-col" style={{ gap: 8 }}>
          <div className="flex" style={{ gap: 8 }}>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Cole instagram.com/p/… ou reel"
              style={{ ...input, flex: 1 }}
            />
            <button
              type="button"
              disabled={sync.isPending || !isInstagramPermalink(url)}
              onClick={() => sync.mutate(url.trim())}
              style={ghost}
            >
              Buscar
            </button>
          </div>
          <button
            type="button"
            disabled={sync.isPending || cooling}
            onClick={() => sync.mutate(undefined)}
            style={ghost}
          >
            {cooling ? "Aguarde ~15s para atualizar de novo" : "Atualizar recentes"}
          </button>
        </div>
      )}

      {list.isLoading ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando posts…</p>
      ) : posts.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
          {tab === "local"
            ? "Nenhum post publicado por aqui ainda. Use a aba Já no Instagram."
            : "Nada encontrado. Cole o link do post ou toque em Atualizar."}
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
            gap: 8,
          }}
        >
          {posts.map((p) => (
            <button
              key={`${p.source}-${p.platformPostId}`}
              type="button"
              onClick={() => setSelected(p)}
              style={{
                padding: 0,
                border: "1px solid var(--border)",
                borderRadius: 8,
                overflow: "hidden",
                background: "var(--bg-surface)",
                cursor: "pointer",
                textAlign: "left",
              }}
            >
              <Thumb url={p.thumbnailUrl} tall />
              <div
                style={{
                  padding: 6,
                  fontSize: 11,
                  color: "var(--text-muted)",
                  height: 36,
                  overflow: "hidden",
                }}
              >
                {p.caption || "Sem legenda"}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Thumb({ url, tall }: { url: string | null; tall?: boolean }) {
  const h = tall ? 110 : 56;
  if (!url) {
    return (
      <div
        style={{
          width: "100%",
          height: h,
          background: "var(--bg-overlay)",
        }}
      />
    );
  }
  return (
    <img
      src={url}
      alt=""
      style={{ width: "100%", height: h, objectFit: "cover", display: "block" }}
    />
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
const ghost: React.CSSProperties = {
  height: 32,
  padding: "0 12px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border)",
  background: "transparent",
  fontSize: 12,
  cursor: "pointer",
  color: "var(--text-primary)",
};
const primary: React.CSSProperties = {
  ...ghost,
  background: "var(--brand-400)",
  color: "#fff",
  border: "none",
};
const tabOn: React.CSSProperties = { ...ghost, background: "var(--bg-overlay)" };
const tabOff: React.CSSProperties = ghost;
