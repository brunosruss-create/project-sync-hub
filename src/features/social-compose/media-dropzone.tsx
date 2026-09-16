import * as React from "react";
import { Loader2, Plus, ImageIcon, Film, GripVertical, Link2, X } from "lucide-react";
import { toast } from "sonner";
import type { StoredMediaItem } from "@/lib/social-post-validation";
import {
  classifyFile,
  probeImage,
  probeVideo,
  uploadSocialMedia,
} from "@/lib/social-media-upload";
import { mediaTypeFromMimeOrUrl } from "@/lib/social-post-validation";
import { useLocale } from "@/i18n/locale-provider";

type Props = {
  items: StoredMediaItem[];
  onChange: (items: StoredMediaItem[]) => void;
  ownerUserId: string | null;
  accept?: string;
  helper?: string;
};

export function MediaDropzone({ items, onChange, ownerUserId, accept, helper }: Props) {
  const { t } = useLocale();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [showUrl, setShowUrl] = React.useState(false);
  const [urlInput, setUrlInput] = React.useState("");
  const [dragIndex, setDragIndex] = React.useState<number | null>(null);

  const addFiles = async (files: FileList | File[]) => {
    if (!ownerUserId) {
      toast.error(t("social.sessionExpired"));
      return;
    }
    const list = Array.from(files);
    if (list.length === 0) return;
    setUploading(true);
    const next: StoredMediaItem[] = [...items];
    try {
      for (const file of list) {
        const check = classifyFile(file);
        if (!check.ok) {
          toast.error(check.reason ?? t("social.invalidFile"));
          continue;
        }
        const uploaded = await uploadSocialMedia(file, ownerUserId);
        const item: StoredMediaItem = {
          url: uploaded.url,
          type: check.type,
          mime: uploaded.mime,
          name: uploaded.name,
        };
        try {
          if (check.type === "image") {
            const dim = await probeImage(item.url);
            item.width = dim.width;
            item.height = dim.height;
          } else {
            const meta = await probeVideo(item.url);
            item.durationSec = meta.durationSec;
            item.width = meta.width;
            item.height = meta.height;
          }
        } catch {
          /* preview metadata is best-effort */
        }
        next.push(item);
      }
      onChange(next);
    } catch (e: any) {
      toast.error(e?.message ?? t("social.uploadFailDot"));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const addUrl = async () => {
    const raw = urlInput.trim();
    if (!raw) return;
    try {
      new URL(raw);
    } catch {
      toast.error(t("social.invalidUrl"));
      return;
    }
    const type = mediaTypeFromMimeOrUrl(undefined, raw);
    const item: StoredMediaItem = { url: raw, type, name: raw };
    try {
      if (type === "image") {
        const dim = await probeImage(raw);
        item.width = dim.width;
        item.height = dim.height;
      } else {
        const meta = await probeVideo(raw);
        item.durationSec = meta.durationSec;
        item.width = meta.width;
        item.height = meta.height;
      }
    } catch {
      /* ok */
    }
    onChange([...items, item]);
    setUrlInput("");
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files);
  };

  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => !uploading && inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        style={{
          border: `1px dashed ${dragOver ? "var(--brand-400)" : "var(--border-strong)"}`,
          borderRadius: "var(--radius-control)",
          padding: 20,
          textAlign: "center",
          cursor: uploading ? "wait" : "pointer",
          background: dragOver
            ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
            : "var(--bg-base)",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={
            accept ||
            "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm"
          }
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
          }}
        />
        {uploading ? (
          <div className="inline-flex items-center" style={{ gap: 8, fontSize: 13, color: "var(--text-muted)" }}>
            <Loader2 size={16} className="animate-spin" />
            Enviando…
          </div>
        ) : (
          <>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {helper ? t("social.dropHere") : t("social.dropMedia")}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {helper ?? t("social.orChoose")}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
              Foto até 15 MB · vídeo até 500 MB
            </div>
          </>
        )}
      </div>

      {items.length > 0 && (
        <ul className="flex flex-col" style={{ gap: 8 }}>
          {items.map((it, idx) => (
            <li
              key={`${it.url}-${idx}`}
              draggable={items.length > 1}
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex == null || dragIndex === idx) return;
                const copy = [...items];
                const [moved] = copy.splice(dragIndex, 1);
                copy.splice(idx, 0, moved);
                onChange(copy);
                setDragIndex(null);
              }}
              className="flex items-center"
              style={{
                gap: 10,
                padding: 8,
                borderRadius: "var(--radius-control)",
                border: "1px solid var(--border)",
                background: "var(--bg-surface)",
              }}
            >
              {items.length > 1 && (
                <GripVertical size={14} style={{ color: "var(--text-muted)", cursor: "grab", flexShrink: 0 }} />
              )}
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 8,
                  overflow: "hidden",
                  background: "var(--bg-overlay)",
                  flexShrink: 0,
                }}
              >
                {it.type === "video" ? (
                  <video src={it.url} muted style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <img src={it.url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="flex items-center" style={{ gap: 6 }}>
                  {it.type === "video" ? (
                    <Film size={14} style={{ color: "var(--brand-400)" }} />
                  ) : (
                    <ImageIcon size={14} style={{ color: "var(--brand-400)" }} />
                  )}
                  <span style={{ fontSize: 13, fontWeight: 600 }}>
                    {it.type === "video" ? t("social.video") : t("social.photo")}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                  {it.name ?? it.url}
                  {it.type === "video" && it.durationSec != null ? ` · ${it.durationSec}s` : ""}
                  {it.width && it.height ? ` · ${it.width}×${it.height}` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
                aria-label={t("common.remove")}
                style={{
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "var(--text-muted)",
                  padding: 4,
                }}
              >
                <X size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <button
        type="button"
        onClick={() => setShowUrl((v) => !v)}
        className="inline-flex items-center"
        style={{
          gap: 6,
          background: "transparent",
          border: "none",
          color: "var(--text-muted)",
          fontSize: 12,
          cursor: "pointer",
          padding: 0,
          alignSelf: "flex-start",
        }}
      >
        <Link2 size={13} />
        {showUrl ? t("social.hidePublicLink") : t("social.havePublicLink")}
      </button>
      {showUrl && (
        <div className="flex" style={{ gap: 8 }}>
          <input
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://…"
            style={{
              flex: 1,
              height: 36,
              padding: "0 10px",
              borderRadius: "var(--radius-control)",
              border: "1px solid var(--border)",
              background: "var(--bg-base)",
              color: "var(--text-primary)",
              fontSize: 13,
            }}
          />
          <button type="button" className="btn-primary" onClick={() => void addUrl()}>
            <Plus size={14} />
            Adicionar
          </button>
        </div>
      )}
    </div>
  );
}
