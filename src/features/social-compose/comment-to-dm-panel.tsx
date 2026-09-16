import * as React from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { upsertCommentAutomation, toggleCommentAutomation } from "@/lib/comment-automations.functions";
import { useLocale } from "@/i18n/locale-provider";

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
  const { t } = useLocale();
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
          ? t("social.dmOnKeyword")
          : t("social.savedPendingIg"),
      );
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("content.saveFail")),
  });

  const toggle = useMutation({
    mutationFn: (active: boolean) => toggleFn({ data: { id: initial!.id!, active } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-posts"] });
      qc.invalidateQueries({ queryKey: ["comment-automations"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("common.fail")),
  });

  if (!igConnected) {
    return (
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        {t("social.connectIgLead")}
        <a href="/connections" style={{ color: "var(--brand-400)" }}>
          {t("chrome.titles.connections")}
        </a>
        {t("social.connectIgTail")}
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
          {open ? t("social.hideCommentReply") : t("social.whenSomeoneComments")}
        </button>
      )}
      {(!collapsedDefault || open) && (
        <div className="flex flex-col" style={{ gap: 8, marginTop: collapsedDefault ? 10 : 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>{t("social.replyCommentDm")}</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {t("social.replyCommentDmBody")}
          </p>
          {initial?.status && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("social.statusLabel")}{" "}
              {initial.status === "pending"
                ? t("social.pendingPublish")
                : initial.status === "active"
                  ? t("social.autoOn")
                  : initial.status === "paused"
                    ? t("social.autoOff")
                    : initial.status === "failed"
                      ? t("social.statusFailed")
                      : initial.status}
              {initial.error_message ? ` — ${initial.error_message}` : ""}
            </div>
          )}
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={t("social.keywordPh")}
            style={fieldStyle}
          />
          <textarea
            value={dm}
            onChange={(e) => setDm(e.target.value)}
            placeholder={t("social.dmBodyPh")}
            style={{ ...fieldStyle, minHeight: 72, height: "auto", padding: 10 }}
          />
          <div className="flex items-center" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn-primary"
              disabled={save.isPending || !keyword.trim() || !dm.trim()}
              onClick={() => save.mutate()}
            >
              {save.isPending ? t("common.saving") : initial?.id ? t("inbox.saveShort") : t("social.turnOn")}
            </button>
            {initial?.id && initial.status === "active" && (
              <button type="button" style={ghostBtn} onClick={() => toggle.mutate(false)}>
                {t("social.pause")}
              </button>
            )}
            {initial?.id && initial.status === "paused" && (
              <button type="button" style={ghostBtn} onClick={() => toggle.mutate(true)}>
                {t("social.resume")}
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
  const { t } = useLocale();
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
        {open ? t("social.hideCommentReply") : t("social.whenSomeoneComments")}
      </button>
      {open && (
        <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {t("social.draftDmHint")}
            {!igSelected ? t("social.markIg") : ""}
          </p>
          <input
            value={keyword}
            onChange={(e) => onKeyword(e.target.value)}
            placeholder={t("social.keywordPh")}
            style={fieldStyle}
          />
          <textarea
            value={dm}
            onChange={(e) => onDm(e.target.value)}
            placeholder={t("social.dmBodyPh")}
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
