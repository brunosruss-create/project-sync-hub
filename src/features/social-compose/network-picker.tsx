import * as React from "react";
import {
  describeComposeFit,
  getLimits,
  PLATFORM_LABELS,
  POST_TYPE_LABELS,
  suggestPostType,
  type PostType,
  type SocialPlatform,
  type StoredMediaItem,
} from "@/lib/social-post-validation";

export type TargetDraft = {
  connectionId: string;
  platform: SocialPlatform;
  accountName: string;
  postType: PostType | null;
  textOverride?: string;
  title?: string;
  firstComment?: string;
  youtubePlaylistId?: string;
};

type Account = {
  id: string;
  platform: SocialPlatform;
  account_name?: string | null;
};

type Props = {
  accounts: Account[];
  media: StoredMediaItem[];
  targets: TargetDraft[];
  onChange: (targets: TargetDraft[]) => void;
};

export function NetworkPicker({ accounts, media, targets, onChange }: Props) {
  const mediaItems = media.map((m) => ({
    type: m.type,
    mime: m.mime,
    durationSec: m.durationSec,
  }));

  const toggle = (account: Account) => {
    const selected = targets.some((t) => t.connectionId === account.id);
    if (selected) {
      onChange(targets.filter((t) => t.connectionId !== account.id));
      return;
    }
    const fit = describeComposeFit(account.platform, mediaItems);
    const suggested =
      media.length > 0 ? suggestPostType(account.platform, mediaItems) : null;
    onChange([
      ...targets,
      {
        connectionId: account.id,
        platform: account.platform,
        accountName: account.account_name ?? account.platform,
        postType: suggested ?? fit.postTypes[0] ?? null,
      },
    ]);
  };

  const setType = (connectionId: string, postType: PostType) => {
    onChange(targets.map((t) => (t.connectionId === connectionId ? { ...t, postType } : t)));
  };

  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      {accounts.map((a) => {
        const selected = targets.find((t) => t.connectionId === a.id);
        const fit = describeComposeFit(a.platform, mediaItems);
        const blocked = media.length > 0 && !fit.compatible;
        const needsMedia = media.length === 0;
        return (
          <div
            key={a.id}
            style={{
              padding: 10,
              borderRadius: "var(--radius-control)",
              border: "1px solid var(--border)",
              opacity: blocked ? 0.7 : 1,
            }}
          >
            <label className="flex items-start" style={{ gap: 10, cursor: blocked ? "not-allowed" : "pointer" }}>
              <input
                type="checkbox"
                checked={!!selected}
                disabled={blocked}
                onChange={() => toggle(a)}
                style={{ marginTop: 3 }}
              />
              <span>
                <span style={{ fontSize: 13, fontWeight: 500 }}>
                  {PLATFORM_LABELS[a.platform]}
                  {a.account_name ? ` (${a.account_name})` : ""}
                </span>
                {a.platform === "facebook" && media.length > 1 && (
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                    O Facebook publica só a primeira foto/vídeo.
                  </div>
                )}
                {blocked && (
                  <div style={{ fontSize: 12, color: "#B45309", marginTop: 2 }}>
                    {fit.reason ?? "Formato incompatível com esta rede."}
                  </div>
                )}
              </span>
            </label>
            {selected && (
              <div style={{ marginLeft: 24, marginTop: 8 }}>
                {needsMedia ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    Adicione uma foto ou vídeo para escolher o tipo.
                  </div>
                ) : (
                  <div className="flex flex-wrap" style={{ gap: 6 }}>
                    {fit.postTypes.map((pt) => {
                      const active = selected.postType === pt;
                      return (
                        <button
                          key={pt}
                          type="button"
                          onClick={() => setType(a.id, pt)}
                          style={{
                            height: 28,
                            padding: "0 10px",
                            borderRadius: "var(--radius-pill)",
                            border: `1px solid ${active ? "var(--brand-400)" : "var(--border-strong)"}`,
                            background: active
                              ? "color-mix(in oklab, var(--brand-400) 14%, transparent)"
                              : "transparent",
                            color: "var(--text-primary)",
                            fontSize: 12,
                            fontWeight: 500,
                            cursor: "pointer",
                          }}
                        >
                          {POST_TYPE_LABELS[pt]}
                        </button>
                      );
                    })}
                  </div>
                )}
                {selected.postType && getLimits(a.platform, selected.postType)?.titleLimit ? (
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                    Esta rede usa título separado (campo abaixo do texto).
                  </div>
                ) : null}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
