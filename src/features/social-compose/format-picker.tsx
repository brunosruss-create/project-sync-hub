import * as React from "react";
import {
  describePostType,
  getSupportedPostTypes,
  POST_TYPE_LABELS,
  type PostType,
  type SocialPlatform,
} from "@/lib/social-post-validation";

type Props = {
  platform: SocialPlatform;
  value: PostType | null;
  onChange: (pt: PostType) => void;
  /** Quando informado, mostra só estes formatos (os que a mídia atual aceita). */
  types?: PostType[];
};

export function FormatPicker({ platform, value, onChange, types: typesProp }: Props) {
  const types = typesProp ?? getSupportedPostTypes(platform);
  const hint = value ? describePostType(platform, value) : "";

  return (
    <div>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: "var(--text-muted)",
          marginBottom: 6,
          letterSpacing: "0.03em",
          textTransform: "uppercase",
        }}
      >
        Formato
      </div>
      <div className="flex flex-wrap" style={{ gap: 6 }} role="tablist" aria-label="Formato da publicação">
        {types.map((pt) => {
          const active = value === pt;
          return (
            <button
              key={pt}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(pt)}
              style={{
                height: 32,
                padding: "0 12px",
                borderRadius: "var(--radius-pill)",
                border: `1px solid ${active ? "var(--brand-400)" : "var(--border-strong)"}`,
                background: active
                  ? "color-mix(in oklab, var(--brand-400) 14%, transparent)"
                  : "transparent",
                color: "var(--text-primary)",
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              {POST_TYPE_LABELS[pt]}
            </button>
          );
        })}
      </div>
      {hint ? (
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>{hint}</p>
      ) : null}
    </div>
  );
}
