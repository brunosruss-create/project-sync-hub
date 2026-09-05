import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Clock, Send } from "lucide-react";
import {
  addSocialPostTarget,
  listSocialAccounts,
  submitSocialPost,
} from "@/lib/social-publishing.functions";
import {
  getLimits,
  getSupportedPostTypes,
  mediaSubsetForPlatform,
  PLATFORM_LABELS,
  resolveTargetMedia,
  suggestPostType,
  validatePostTarget,
  type PostType,
  type SocialPlatform,
  type StoredMediaItem,
} from "@/lib/social-post-validation";
import { FormatPicker } from "@/features/social-compose/format-picker";

type TargetRow = {
  platform?: string;
  media_items?: unknown;
  media_urls?: unknown;
  text?: string | null;
};

type Account = {
  id: string;
  platform: SocialPlatform;
  account_name?: string | null;
  status?: string;
};

function richestMedia(targets: TargetRow[]): StoredMediaItem[] {
  let best: StoredMediaItem[] = [];
  for (const t of targets) {
    const items = resolveTargetMedia(t);
    if (items.length > best.length) best = items;
  }
  return best;
}

export function AddNetworkPanel({
  postId,
  baseText,
  targets,
  onPublished,
}: {
  postId: string;
  baseText: string;
  targets: TargetRow[];
  onPublished: () => void;
}) {
  const listFn = useServerFn(listSocialAccounts);
  const addFn = useServerFn(addSocialPostTarget);
  const submitFn = useServerFn(submitSocialPost);
  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => listFn(),
    staleTime: 30_000,
  });

  const used = new Set((targets ?? []).map((t) => t.platform).filter(Boolean));
  const accounts = ((accountsQ.data?.accounts ?? []) as Account[]).filter(
    (a) => a.status === "connected" && !used.has(a.platform),
  );

  const media = richestMedia(targets ?? []);
  const mediaItems = media.map((m) => ({
    type: m.type,
    mime: m.mime,
    durationSec: m.durationSec,
  }));

  const [connectionId, setConnectionId] = React.useState("");
  const [postType, setPostType] = React.useState<PostType | null>(null);
  const [text, setText] = React.useState(baseText);
  const [title, setTitle] = React.useState("");
  const [scheduledFor, setScheduledFor] = React.useState("");
  const timezone = React.useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    [],
  );

  React.useEffect(() => {
    setText(baseText);
  }, [baseText]);

  const selected = accounts.find((a) => a.id === connectionId) ?? null;

  React.useEffect(() => {
    if (!selected) {
      setPostType(null);
      return;
    }
    const subset = mediaSubsetForPlatform(selected.platform, mediaItems);
    const types = getSupportedPostTypes(selected.platform);
    setPostType(
      media.length > 0
        ? (suggestPostType(selected.platform, subset) ?? types[0] ?? null)
        : (types[0] ?? null),
    );
  }, [connectionId]);

  const subset = selected ? mediaSubsetForPlatform(selected.platform, media) : media;
  const subsetHints = subset.map((m) => ({
    type: m.type,
    mime: m.mime,
    durationSec: m.durationSec,
  }));
  const titleLimit = selected && postType ? getLimits(selected.platform, postType)?.titleLimit : null;

  const validation = selected && postType
    ? validatePostTarget({
        platform: selected.platform,
        postType,
        text,
        title: title || undefined,
        mediaItems: subsetHints,
      })
    : null;
  const titleMissing = Boolean(titleLimit && !title.trim());
  const canSubmit = Boolean(selected && postType && validation?.valid && !titleMissing);

  const facebookOnlyOne =
    media.length <= 1 &&
    (targets ?? []).every((t) => t.platform === "facebook" || !t.platform);

  const publish = useMutation({
    mutationFn: async (mode: "now" | "scheduled") => {
      if (!selected || !postType) throw new Error("Escolha a rede e o formato.");
      if (mode === "scheduled") {
        if (!scheduledFor) throw new Error("Defina a data e hora do agendamento.");
        const when = new Date(scheduledFor);
        if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
          throw new Error("O horário de agendamento precisa ser no futuro.");
        }
      }
      const { id: targetId } = await addFn({
        data: {
          postId,
          connectionId: selected.id,
          platform: selected.platform,
          postType,
          text,
          title: title.trim() || undefined,
          mediaUrls: subset.map((m) => m.url),
          mediaItems: subset,
        },
      });
      const iso =
        mode === "scheduled" && scheduledFor
          ? new Date(scheduledFor).toISOString()
          : undefined;
      const resp = await submitFn({
        data: {
          postId,
          targets: [
            {
              targetId,
              mode,
              ...(mode === "scheduled" ? { scheduledFor: iso, timezone } : {}),
            },
          ],
        },
      });
      const fail = (resp.results ?? []).find((r: { ok: boolean; error?: string }) => !r.ok);
      if (fail) throw new Error(fail.error ?? "Falha ao publicar nesta rede.");
    },
    onSuccess: (_d, mode) => {
      toast.success(mode === "now" ? "Publicando nesta rede…" : "Agendado nesta rede.");
      setConnectionId("");
      setPostType(null);
      setScheduledFor("");
      onPublished();
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao publicar nesta rede."),
  });

  if (accountsQ.isLoading) return null;
  if (accounts.length === 0) {
    return (
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 12 }}>
        Todas as contas conectadas já estão neste post.
      </p>
    );
  }

  return (
    <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)" }}>
      <div
        style={{
          fontSize: 12,
          fontWeight: 600,
          color: "var(--text-muted)",
          marginBottom: 8,
          textTransform: "uppercase",
          letterSpacing: "0.04em",
        }}
      >
        Publicar em outra rede
      </div>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
        Reaproveita a mídia e a legenda deste post. O destino que já saiu não muda.
      </p>
      {facebookOnlyOne && (
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
          Este post tem 1 arquivo. Carrossel no Instagram precisa de 2 a 10. Para mais
          fotos, crie um post novo.
        </p>
      )}

      <div className="flex flex-col" style={{ gap: 8, marginBottom: 12 }}>
        {accounts.map((a) => {
          const on = a.id === connectionId;
          return (
            <label
              key={a.id}
              className="flex items-center"
              style={{ gap: 8, cursor: "pointer", fontSize: 13 }}
            >
              <input
                type="radio"
                name="add-network"
                checked={on}
                onChange={() => setConnectionId(a.id)}
              />
              {PLATFORM_LABELS[a.platform]}
              {a.account_name ? ` (${a.account_name})` : ""}
            </label>
          );
        })}
      </div>

      {selected && (
        <>
          <FormatPicker
            platform={selected.platform}
            value={postType}
            onChange={setPostType}
          />
          {validation && !validation.valid && postType ? (
            <p style={{ fontSize: 12, color: "#B45309", marginTop: 8 }}>
              {validation.violations[0]?.message}{" "}
              {validation.violations[0]?.constraint === "format" ||
              validation.violations[0]?.constraint === "media_required"
                ? "Para outro arquivo, use Novo post."
                : ""}
            </p>
          ) : null}
          {titleLimit ? (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, titleLimit))}
              placeholder="Título (obrigatório nesta rede)"
              style={{
                width: "100%",
                height: 36,
                marginTop: 10,
                padding: "0 10px",
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--border-strong)",
                background: "var(--bg-base)",
                color: "var(--text-primary)",
                fontSize: 14,
              }}
            />
          ) : null}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            style={{
              width: "100%",
              marginTop: 10,
              padding: 8,
              fontSize: 13,
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-control)",
              background: "var(--bg-base)",
              color: "var(--text-primary)",
              fontFamily: "inherit",
            }}
          />
          {titleMissing ? (
            <p style={{ fontSize: 12, color: "#B45309", marginTop: 8 }}>Preencha o título.</p>
          ) : null}
          <div className="flex flex-wrap items-center" style={{ gap: 10, marginTop: 12 }}>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              style={{
                height: 34,
                padding: "0 10px",
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--border-strong)",
                background: "var(--bg-surface)",
                color: "var(--text-primary)",
                fontSize: 13,
              }}
            />
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{timezone}</span>
          </div>
          <div className="flex items-center" style={{ gap: 8, marginTop: 10 }}>
            <button
              type="button"
              className="btn-primary"
              disabled={publish.isPending || !canSubmit}
              onClick={() => publish.mutate("now")}
            >
              <Send size={14} />
              {publish.isPending ? "Publicando…" : "Publicar agora"}
            </button>
            <button
              type="button"
              disabled={publish.isPending || !canSubmit}
              onClick={() => publish.mutate("scheduled")}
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
                cursor: "pointer",
              }}
            >
              <Clock size={14} />
              Agendar
            </button>
          </div>
        </>
      )}
    </div>
  );
}
