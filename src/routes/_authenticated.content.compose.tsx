import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Sparkles, Loader2, Facebook, Instagram, Youtube, Music2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { submitBrief } from "@/lib/content-generation.functions";
import { listSocialAccounts } from "@/lib/social-publishing.functions";
import {
  TEMPLATE_CATEGORIES,
  POST_FORMATS,
  type TemplateCategory,
  type PostFormat,
  type TargetNetwork,
} from "@/features/content-generation/types";
import { checkFormatCompatibility } from "@/features/content-generation/format-compatibility";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

export const Route = createFileRoute("/_authenticated/content/compose")({
  component: ComposePage,
});

const CATEGORY_KEY: Record<TemplateCategory, MessageKey> = {
  promo: "content.promo",
  novidade: "content.novelty",
  depoimento: "content.testimonial",
  agenda: "content.calendar",
  dica: "content.tip",
  institucional: "content.institutional",
  antes_depois: "content.beforeAfter",
  catalogo: "content.catalog",
};

const FORMAT_KEY: Record<PostFormat, MessageKey> = {
  single: "content.single",
  carousel: "content.carousel",
  story: "content.story",
};

const NETWORK_ICON: Record<TargetNetwork, React.ReactNode> = {
  facebook: <Facebook size={14} />,
  instagram: <Instagram size={14} />,
  tiktok: <Music2 size={14} />,
  youtube: <Youtube size={14} />,
};

const NETWORK_LABEL: Record<TargetNetwork, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
};

// Tom de voz — chips prontos + livre. Cliente não precisa escrever prompt.
const TONE_CHIPS = [
  { key: "profissional", labelKey: "content.tonePro" as const },
  { key: "divertido", labelKey: "content.toneFun" as const },
  { key: "motivacional", labelKey: "content.toneMotiv" as const },
  { key: "acolhedor", labelKey: "content.toneWarm" as const },
  { key: "vendedor", labelKey: "content.toneSales" as const },
  { key: "educativo", labelKey: "content.toneEdu" as const },
] as const;

function ComposePage() {
  const { t, locale } = useLocale();
  const nav = useNavigate();
  const submitFn = useServerFn(submitBrief);
  const accountsFn = useServerFn(listSocialAccounts);

  const accountsQ = useQuery({
    queryKey: ["social-accounts"],
    queryFn: () => accountsFn(),
  });
  const availableNetworks = React.useMemo<TargetNetwork[]>(() => {
    const accounts = accountsQ.data?.accounts ?? [];
    const connected = new Set(
      accounts
        .filter((a: any) => a.status === "connected")
        .map((a: any) => a.platform as TargetNetwork),
    );
    return Array.from(connected);
  }, [accountsQ.data]);

  const [category, setCategory] = React.useState<TemplateCategory>("promo");
  const [format, setFormat] = React.useState<PostFormat>("single");
  const [slideCount, setSlideCount] = React.useState(3);
  const [networks, setNetworks] = React.useState<TargetNetwork[]>([]);
  const [objective, setObjective] = React.useState("");
  const [tone, setTone] = React.useState<string>("profissional");
  const [fullAiCreative, setFullAiCreative] = React.useState(false);

  React.useEffect(() => {
    if (availableNetworks.length > 0 && networks.length === 0) {
      setNetworks(availableNetworks);
    }
  }, [availableNetworks, networks.length]);

  const incompat = React.useMemo(
    () => checkFormatCompatibility(format, networks, locale),
    [format, networks, locale],
  );

  const submit = useMutation({
    mutationFn: () =>
      submitFn({
        data: {
          templateCategory: category,
          postFormat: format,
          carouselSlideCount: format === "carousel" ? slideCount : undefined,
          targetNetworks: networks,
          freeTextObjective: objective || undefined,
          toneOverride: tone || undefined,
          aiImageOptin: fullAiCreative,
        },
      }),
    onSuccess: () => {
      toast.success(t("content.generating"));
      nav({ to: "/content/assets" });
    },
    onError: (e: any) => toast.error(e?.message ?? t("content.generateFail")),
  });

  const toggleNetwork = (n: TargetNetwork) => {
    setNetworks((prev) => (prev.includes(n) ? prev.filter((x) => x !== n) : [...prev, n]));
  };

  const canSubmit =
    networks.length > 0 &&
    incompat.length === 0 &&
    objective.trim().length > 0 &&
    !submit.isPending;

  return (
    <div className="flex flex-col" style={{ gap: 14, maxWidth: 760 }}>
      {/* Objetivo — mais espaço, é o campo mais importante */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.aboutPost")}</label>
        <textarea
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          placeholder={t("content.aboutPh")}
          rows={3}
          style={{ ...input, resize: "vertical", fontFamily: "inherit", minHeight: 90 }}
        />
        <div style={hint}>{t("content.aboutHint")}</div>
      </Card>

      {/* Categoria */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.postType")}</label>
        <div
          className="grid"
          style={{ gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}
        >
          {TEMPLATE_CATEGORIES.map((c) => (
            <Chip
              key={c}
              active={category === c}
              onClick={() => setCategory(c)}
              label={t(CATEGORY_KEY[c])}
            />
          ))}
        </div>
      </Card>

      {/* Formato */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.format")}</label>
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {POST_FORMATS.map((f) => (
            <Chip
              key={f}
              active={format === f}
              onClick={() => setFormat(f)}
              label={t(FORMAT_KEY[f])}
            />
          ))}
        </div>
        {format === "carousel" ? (
          <div style={{ marginTop: 14 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("content.slides")}</span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{slideCount}</span>
            </div>
            <input
              type="range"
              min={2}
              max={10}
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </div>
        ) : null}
      </Card>

      {/* Redes */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.publishOn")}</label>
        {availableNetworks.length === 0 ? (
          <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
            {t("content.noNetworks")}
            <a href="/connections" style={{ color: "var(--brand-400)" }}>
              {t("content.connectInChannels")}
            </a>
          </div>
        ) : (
          <div className="flex flex-wrap" style={{ gap: 8 }}>
            {availableNetworks.map((n) => {
              const selected = networks.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => toggleNetwork(n)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 14px",
                    borderRadius: "var(--radius-pill)",
                    border: `1px solid ${selected ? "var(--brand-400)" : "var(--border-strong)"}`,
                    background: selected
                      ? "color-mix(in oklab, var(--brand-400) 14%, transparent)"
                      : "var(--bg-surface)",
                    color: selected ? "var(--brand-400)" : "var(--text-primary)",
                    fontSize: 13,
                    fontWeight: selected ? 600 : 500,
                    cursor: "pointer",
                  }}
                >
                  {NETWORK_ICON[n]}
                  {NETWORK_LABEL[n]}
                </button>
              );
            })}
          </div>
        )}
        {incompat.length > 0 ? (
          <div
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: "var(--radius-control)",
              background: "color-mix(in oklab, var(--danger, #EF4444) 8%, transparent)",
              color: "var(--danger, #B91C1C)",
              fontSize: 12,
            }}
          >
            {incompat.map((i) => i.reason).join(". ")}. {t("content.pickOtherFormat")}
          </div>
        ) : null}
      </Card>

      {/* Tom de voz — chips dinâmicos */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.messageTone")}</label>
        <div className="flex flex-wrap" style={{ gap: 6 }}>
          {TONE_CHIPS.map((chip) => (
            <Chip
              key={chip.key}
              active={tone === chip.key}
              onClick={() => setTone(chip.key)}
              label={t(chip.labelKey)}
              size="sm"
            />
          ))}
        </div>
      </Card>

      {/* Modo de criação do visual */}
      <Card style={{ padding: 20 }}>
        <label style={sectionLabel}>{t("content.creativeStyle")}</label>
        <div className="flex flex-col" style={{ gap: 8 }}>
          <button
            type="button"
            onClick={() => setFullAiCreative(false)}
            style={modeOption(!fullAiCreative)}
          >
            <div style={{ fontSize: 13, fontWeight: 600 }}>{t("content.standardFast")}</div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
              {t("content.standardFastHint")}
            </div>
          </button>
          <button
            type="button"
            onClick={() => setFullAiCreative(true)}
            style={modeOption(fullAiCreative)}
          >
            <div style={{ fontSize: 13, fontWeight: 600 }}>
              {t("content.fullAi")}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
              {t("content.fullAiHint")}
            </div>
          </button>
        </div>
      </Card>

      {/* Botão fixo */}
      <div className="flex justify-end" style={{ marginTop: 4 }}>
        <button
          onClick={() => submit.mutate()}
          disabled={!canSubmit}
          className="btn-primary"
          style={{
            opacity: canSubmit ? 1 : 0.5,
            cursor: canSubmit ? "pointer" : "not-allowed",
            height: 40,
            padding: "0 22px",
            fontSize: 14,
          }}
        >
          {submit.isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Sparkles size={14} />
          )}
          {t("content.generatePost")}
        </button>
      </div>
    </div>
  );
}

function Chip({
  active,
  onClick,
  label,
  size = "md",
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        padding: size === "sm" ? "6px 14px" : "10px 12px",
        borderRadius: size === "sm" ? "var(--radius-pill)" : "var(--radius-control)",
        border: `1px solid ${active ? "var(--brand-400)" : "var(--border-strong)"}`,
        background: active
          ? "color-mix(in oklab, var(--brand-400) 12%, transparent)"
          : "var(--bg-surface)",
        color: active ? "var(--brand-400)" : "var(--text-primary)",
        fontSize: size === "sm" ? 12 : 13,
        fontWeight: active ? 600 : 500,
        cursor: "pointer",
        transition: "background 120ms ease, border-color 120ms ease",
      }}
    >
      {label}
    </button>
  );
}

const sectionLabel: React.CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 600,
  color: "var(--text-muted)",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  marginBottom: 10,
};

const input: React.CSSProperties = {
  width: "100%",
  padding: "10px 14px",
  fontSize: 13,
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border-strong)",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
};

const hint: React.CSSProperties = {
  fontSize: 11,
  color: "var(--text-muted)",
  marginTop: 6,
};

function modeOption(active: boolean): React.CSSProperties {
  return {
    textAlign: "left",
    padding: "12px 14px",
    borderRadius: "var(--radius-control)",
    border: `1px solid ${active ? "var(--brand-400)" : "var(--border-strong)"}`,
    background: active
      ? "color-mix(in oklab, var(--brand-400) 10%, transparent)"
      : "var(--bg-surface)",
    cursor: "pointer",
  };
}
