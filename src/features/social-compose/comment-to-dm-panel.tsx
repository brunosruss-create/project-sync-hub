import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { upsertCommentAutomation, toggleCommentAutomation } from "@/lib/comment-automations.functions";

const STATUS_LABEL: Record<string, string> = {
  pending: "Aguardando o Instagram publicar",
  active: "Ligada",
  paused: "Pausada",
  failed: "Falhou",
};

type Props = {
  postId: string;
  initial?: {
    id?: string;
    keyword?: string;
    dm_message?: string;
    status?: string;
    error_message?: string | null;
  } | null;
  igPublished: boolean;
  igConnected: boolean;
  collapsedDefault?: boolean;
};

export function CommentToDmPanel({
  postId,
  initial,
  igPublished,
  igConnected,
  collapsedDefault,
}: Props) {
  const qc = useQueryClient();
  const upsertFn = useServerFn(upsertCommentAutomation);
  const toggleFn = useServerFn(toggleCommentAutomation);
  const [open, setOpen] = React.useState(!collapsedDefault || Boolean(initial?.keyword));
  const [keyword, setKeyword] = React.useState(initial?.keyword ?? "");
  const [dm, setDm] = React.useState(initial?.dm_message ?? "");

  React.useEffect(() => {
    setKeyword(initial?.keyword ?? "");
    setDm(initial?.dm_message ?? "");
  }, [initial?.keyword, initial?.dm_message]);

  const save = useMutation({
    mutationFn: () =>
      upsertFn({
        data: { postId, keyword: keyword.trim(), dmMessage: dm.trim() },
      }),
    onSuccess: () => {
      toast.success(
        igPublished
          ? "Quem comentar essa palavra recebe a DM."
          : "Salvo. Liga sozinho quando o Instagram confirmar a publicação.",
      );
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao salvar."),
  });

  const toggle = useMutation({
    mutationFn: (active: boolean) => toggleFn({ data: { id: initial!.id!, active } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha."),
  });

  if (!igConnected) {
    return (
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        Conecte o Instagram em{" "}
        <a href="/connections" style={{ color: "var(--brand-400)" }}>
          Integrações
        </a>{" "}
        para responder comentários com DM.
      </div>
    );
  }

  return (
    <div>
      {collapsedDefault && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{
            background: "transparent",
            border: "none",
            color: "var(--brand-400)",
            fontSize: 13,
            cursor: "pointer",
            padding: 0,
          }}
        >
          {open ? "Ocultar resposta de comentário" : "Quando alguém comentar…"}
        </button>
      )}
      {(!collapsedDefault || open) && (
        <div className="flex flex-col" style={{ gap: 8, marginTop: collapsedDefault ? 10 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Responder comentário com DM</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Quem comentar a palavra no Instagram recebe essa mensagem no Direct. A conversa aparece em
            Conversas.
          </p>
          {initial?.status && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Status: {STATUS_LABEL[initial.status] ?? initial.status}
              {initial.error_message ? ` — ${initial.error_message}` : ""}
            </div>
          )}
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Palavra-chave (ex.: QUERO)"
            style={fieldStyle}
          />
          <textarea
            value={dm}
            onChange={(e) => setDm(e.target.value)}
            placeholder="Texto da DM"
            style={{ ...fieldStyle, minHeight: 72, height: "auto", padding: 10 }}
          />
          <div className="flex items-center" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn-primary"
              disabled={save.isPending || !keyword.trim() || !dm.trim()}
              onClick={() => save.mutate()}
            >
              {save.isPending ? "Salvando…" : initial?.id ? "Salvar" : "Ligar"}
            </button>
            {initial?.id && initial.status === "active" && (
              <button type="button" style={ghostBtn} onClick={() => toggle.mutate(false)}>
                Pausar
              </button>
            )}
            {initial?.id && initial.status === "paused" && (
              <button type="button" style={ghostBtn} onClick={() => toggle.mutate(true)}>
                Religar
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function DraftCommentToDm({
  keyword,
  dm,
  onKeyword,
  onDm,
  igSelected,
}: {
  keyword: string;
  dm: string;
  onKeyword: (v: string) => void;
  onDm: (v: string) => void;
  igSelected: boolean;
}) {
  const [open, setOpen] = React.useState(Boolean(keyword));
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          background: "transparent",
          border: "none",
          color: "var(--brand-400)",
          fontSize: 13,
          cursor: "pointer",
          padding: 0,
        }}
      >
        {open ? "Ocultar resposta de comentário" : "Quando alguém comentar…"}
      </button>
      {open && (
        <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Opcional. Não atrasa a publicação. Liga no Instagram quando o post sair.
            {!igSelected ? " Marque o Instagram nas redes." : ""}
          </p>
          <input
            value={keyword}
            onChange={(e) => onKeyword(e.target.value)}
            placeholder="Palavra-chave (ex.: QUERO)"
            style={fieldStyle}
          />
          <textarea
            value={dm}
            onChange={(e) => onDm(e.target.value)}
            placeholder="Texto da DM"
            style={{ ...fieldStyle, minHeight: 72, height: "auto", padding: 10 }}
          />
        </div>
      )}
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  width: "100%",
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border)",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
  fontSize: 13,
  fontFamily: "inherit",
};

const ghostBtn: React.CSSProperties = {
  height: 32,
  padding: "0 12px",
  borderRadius: "var(--radius-pill)",
  border: "1px solid var(--border-strong)",
  background: "transparent",
  color: "var(--text-primary)",
  fontSize: 13,
  cursor: "pointer",
};
