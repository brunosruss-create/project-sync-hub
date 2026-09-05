import * as React from "react";
import { Card } from "@/components/ui/card";
import {
  compatibleCrossPosts,
  PLATFORM_LABELS,
  POST_TYPE_LABELS,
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
  sourcePlatform: SocialPlatform;
  sourceType: PostType;
  selected: TargetDraft[];
  onChange: (targets: TargetDraft[]) => void;
};

export function AlsoPublishPicker({
  accounts,
  media,
  sourcePlatform,
  sourceType,
  selected,
  onChange,
}: Props) {
  const mediaItems = media.map((m) => ({
    type: m.type,
    mime: m.mime,
    durationSec: m.durationSec,
  }));
  if (media.length === 0) return null;

  const options = compatibleCrossPosts(sourcePlatform, sourceType, mediaItems);

  const rows = accounts
    .filter((a) => a.platform !== sourcePlatform)
    .map((a) => {
      const opt = options.find((o) => o.platform === a.platform);
      return opt ? { account: a, opt } : null;
    })
    .filter((row): row is { account: Account; opt: (typeof options)[number] } => row != null);

  const toggle = (account: Account, postType: PostType) => {
    const on = selected.some((t) => t.connectionId === account.id);
    if (on) {
      onChange(selected.filter((t) => t.connectionId !== account.id));
      return;
    }
    onChange([
      ...selected,
      {
        connectionId: account.id,
        platform: account.platform,
        accountName: account.account_name ?? account.platform,
        postType,
      },
    ]);
  };

  if (rows.length === 0) return null;

  return (
    <Card style={{ padding: 16 }}>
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
        Também em
      </div>
      <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 10 }}>
        Só aparece a rede que aceita este mesmo arquivo.
      </p>
      <div className="flex flex-col" style={{ gap: 8 }}>
      {rows.map(({ account, opt }) => {
        const on = selected.some((t) => t.connectionId === account.id);
        return (
          <label key={account.id} className="flex items-start" style={{ gap: 10, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={on}
              onChange={() => toggle(account, opt.postType)}
              style={{ marginTop: 3 }}
            />
            <span style={{ fontSize: 13 }}>
              <span style={{ fontWeight: 500 }}>
                Também no {PLATFORM_LABELS[account.platform]}
                {account.account_name ? ` (${account.account_name})` : ""}
              </span>
              <span style={{ color: "var(--text-muted)" }}>
                {" · "}
                {POST_TYPE_LABELS[opt.postType]}
                {opt.usesFirstMediaOnly ? " (só a primeira mídia)" : ""}
              </span>
            </span>
          </label>
        );
      })}
      </div>
    </Card>
  );
}

/** @deprecated use AlsoPublishPicker — mantido para imports antigos */
export const NetworkPicker = AlsoPublishPicker;
