import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  SettingsLayout,
  buttonPrimary,
  buttonSecondary,
  textareaStyle,
} from "@/features/settings/settings-layout";
import { ManagerOnly } from "@/components/manager-only";
import { HintCallout } from "@/components/field-hint";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { notify } from "@/lib/notify";
import {
  getMessageTemplates,
  updateMessageTemplates,
  type MessageTemplate,
} from "@/lib/messages.functions";
import {
  getNativeMetaTemplateStatus,
  submitNativeMetaTemplates,
  type NativeMetaTemplateUi,
} from "@/lib/meta-native-templates.functions";
import { nativeMetaNeedsSubmit } from "@/lib/meta-automation-template";
import {
  MESSAGE_DEFAULTS,
  MESSAGE_ORDER,
  NOTICE_MESSAGE_KEYS,
  IN_CONVERSATION_MESSAGE_KEYS,
  type MessageKey,
} from "@/lib/message-defaults";
import { renderTemplate } from "@/lib/message-templates";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/settings/messages")({
  component: () => (
    <ManagerOnly>
      <MessagesPage />
    </ManagerOnly>
  ),
});

type DraftItem = {
  enabled: boolean;
  text: string;
  hours1?: number;
  hours2?: number;
  secondEnabled?: boolean;
};
type Draft = Record<MessageKey, DraftItem>;

const MESSAGE_ENABLED_VARIANT: Record<"enabled" | "disabled", "success" | "neutral"> = {
  enabled: "success",
  disabled: "neutral",
};

function MessagesPage() {
  const qc = useQueryClient();
  const getFn = useServerFn(getMessageTemplates);
  const updateFn = useServerFn(updateMessageTemplates);
  const metaStatusFn = useServerFn(getNativeMetaTemplateStatus);
  const submitMetaFn = useServerFn(submitNativeMetaTemplates);
  const { data: profile } = useProfile();
  const businessName = (profile as { business_name?: string | null } | null | undefined)
    ?.business_name?.trim() || null;
  const aiEnabled = (profile as { ai_enabled?: boolean | null } | null | undefined)
    ?.ai_enabled === true;

  const q = useQuery({
    queryKey: ["message-templates"],
    queryFn: () => getFn(),
  });
  const metaQ = useQuery({
    queryKey: ["native-meta-templates"],
    queryFn: () => metaStatusFn(),
  });
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [submittingMeta, setSubmittingMeta] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!q.data) return;
    const t = q.data.templates as Record<MessageKey, MessageTemplate>;
    const hours = q.data.reminderHours ?? { hours1: 24, hours2: 1, secondEnabled: true };
    const d = {} as Draft;
    for (const k of MESSAGE_ORDER) {
      d[k] = {
        enabled: t[k]?.enabled ?? false,
        text: t[k]?.text ?? "",
      };
    }
    d.booking_reminder = {
      ...d.booking_reminder,
      hours1: hours.hours1,
      hours2: hours.hours2,
      secondEnabled: hours.secondEnabled,
    };
    setDraft(d);
  }, [q.data]);

  const dirty = React.useMemo(() => {
    if (!q.data || !draft) return false;
    const t = q.data.templates as Record<MessageKey, MessageTemplate>;
    return MESSAGE_ORDER.some((k) => {
      if (draft[k].enabled !== t[k].enabled || draft[k].text !== t[k].text) return true;
      if (k !== "booking_reminder") return false;
      const hours = q.data.reminderHours ?? { hours1: 24, hours2: 1, secondEnabled: true };
      return (
        draft[k].hours1 !== hours.hours1 ||
        draft[k].hours2 !== hours.hours2 ||
        draft[k].secondEnabled !== hours.secondEnabled
      );
    });
  }, [draft, q.data]);

  const set = (k: MessageKey, patch: Partial<DraftItem>) =>
    setDraft((d) => (d ? { ...d, [k]: { ...d[k], ...patch } } : d));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await updateFn({ data: draft });
      await qc.invalidateQueries({ queryKey: ["message-templates"] });
      await qc.invalidateQueries({ queryKey: ["native-meta-templates"] });
      notify.success("Mensagens atualizadas");
    } catch (e) {
      notify.error(e);
    } finally {
      setSaving(false);
    }
  };

  const cloudConnected = metaQ.data?.connected === true;
  const metaByKey = React.useMemo(() => {
    const m = new Map<string, NativeMetaTemplateUi>();
    for (const t of metaQ.data?.templates ?? []) m.set(t.key, t);
    return m;
  }, [metaQ.data]);
  const needsMetaSubmit = (metaQ.data?.templates ?? []).some(nativeMetaNeedsSubmit);
  const metaAllApproved =
    cloudConnected &&
    (metaQ.data?.templates ?? []).length > 0 &&
    (metaQ.data?.templates ?? []).every((t) => t.status === "approved" && !t.sourceChanged);

  const submitMeta = async (keys?: NativeMetaTemplateUi["key"][]) => {
    setSubmittingMeta(keys?.join(",") ?? "all");
    try {
      const r = await submitMetaFn({ data: keys ? { keys } : {} });
      const failed = (r.results ?? []).filter((x) => !x.ok);
      await qc.invalidateQueries({ queryKey: ["native-meta-templates"] });
      if (failed.length) {
        notify.error(failed[0]?.error ?? "A Meta recusou um dos textos.");
      } else {
        notify.success("Pedido enviado. A análise da Meta costuma levar algumas horas.");
      }
    } catch (e) {
      notify.error(e);
    } finally {
      setSubmittingMeta(null);
    }
  };

  return (
    <SettingsLayout
      title="Mensagens"
      description="Textos que o cliente recebe. A secretária cumprimenta quando está ligada; confirmação, lembrete e pesquisa usam os avisos abaixo."
      footer={
        <>
          <button
            style={buttonSecondary}
            onClick={() => {
              if (!q.data) return;
              const t = q.data.templates as Record<MessageKey, MessageTemplate>;
              const hours = q.data.reminderHours ?? {
                hours1: 24,
                hours2: 1,
                secondEnabled: true,
              };
              const d = {} as Draft;
              for (const k of MESSAGE_ORDER) {
                d[k] = {
        enabled: t[k]?.enabled ?? false,
        text: t[k]?.text ?? "",
      };
              }
              d.booking_reminder = {
                ...d.booking_reminder,
                hours1: hours.hours1,
                hours2: hours.hours2,
                secondEnabled: hours.secondEnabled,
              };
              setDraft(d);
            }}
            disabled={!dirty || saving}
          >
            Descartar
          </button>
          <button
            style={buttonPrimary}
            onClick={save}
            disabled={!dirty || saving}
          >
            {saving ? "Salvando…" : "Salvar alterações"}
          </button>
        </>
      }
    >
      {!draft && <div style={{ color: "var(--text-muted)" }}>Carregando…</div>}
      {draft && (
        <div className="flex flex-col" style={{ gap: 28 }}>
          <section className="flex flex-col" style={{ gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 600 }}>Avisos que o chatzen manda sozinho</h2>
              <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                Confirmação, lembrete e pesquisa. A Meta lê o mesmo texto desta tela. Você não cria
                modelo.
              </p>
            </div>
            {cloudConnected && (
              <HintCallout>
                {metaAllApproved ? (
                  "A Meta já aprovou estes avisos. Eles saem mesmo quando o cliente não falou recentemente."
                ) : (
                  <>
                    Sem a análise da Meta, lembrete e pesquisa só saem se o cliente acabou de falar.
                    {needsMetaSubmit ? (
                      <>
                        {" "}
                        <button
                          type="button"
                          onClick={() => submitMeta()}
                          disabled={!!submittingMeta}
                          style={{
                            fontWeight: 600,
                            color: "var(--brand-400)",
                            background: "none",
                            border: 0,
                            padding: 0,
                            cursor: submittingMeta ? "not-allowed" : "pointer",
                          }}
                        >
                          {submittingMeta === "all" ? "Enviando…" : "Pedir análise da Meta"}
                        </button>
                      </>
                    ) : (
                      " A análise já está em andamento."
                    )}
                  </>
                )}
              </HintCallout>
            )}
            {NOTICE_MESSAGE_KEYS.map((k) => (
              <MessageCard
                key={k}
                meta={MESSAGE_DEFAULTS[k]}
                value={draft[k]}
                businessName={businessName}
                cloud={metaByKey.get(k) ?? null}
                cloudConnected={cloudConnected}
                submittingMeta={submittingMeta}
                onSubmitMeta={() => submitMeta([k])}
                onChange={(patch) => set(k, patch)}
                onReset={() => set(k, { text: MESSAGE_DEFAULTS[k].default })}
              />
            ))}
          </section>

          <section className="flex flex-col" style={{ gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 600 }}>Na conversa</h2>
              <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
                Ausência, fora do horário e transferência. Entram no meio de um papo já aberto.
              </p>
            </div>
            {aiEnabled ? (
              <HintCallout>
                A secretária cumprimenta. O texto de boas-vindas só vale com a IA desligada — em
                Agente IA.
              </HintCallout>
            ) : (
              <MessageCard
                meta={MESSAGE_DEFAULTS.welcome}
                value={draft.welcome}
                businessName={businessName}
                cloud={null}
                cloudConnected={false}
                submittingMeta={null}
                onChange={(patch) => set("welcome", patch)}
                onReset={() => set("welcome", { text: MESSAGE_DEFAULTS.welcome.default })}
              />
            )}
            {IN_CONVERSATION_MESSAGE_KEYS.map((k) => (
              <MessageCard
                key={k}
                meta={MESSAGE_DEFAULTS[k]}
                value={draft[k]}
                businessName={businessName}
                cloud={null}
                cloudConnected={false}
                submittingMeta={null}
                onChange={(patch) => set(k, patch)}
                onReset={() => set(k, { text: MESSAGE_DEFAULTS[k].default })}
              />
            ))}
          </section>
        </div>
      )}
    </SettingsLayout>
  );
}

function MessageCard({
  meta,
  value,
  businessName,
  cloud,
  cloudConnected,
  submittingMeta,
  onSubmitMeta,
  onChange,
  onReset,
}: {
  meta: (typeof MESSAGE_DEFAULTS)[MessageKey];
  value: DraftItem;
  businessName: string | null;
  cloud: NativeMetaTemplateUi | null;
  cloudConnected: boolean;
  submittingMeta: string | null;
  onSubmitMeta?: () => void;
  onChange: (patch: Partial<DraftItem>) => void;
  onReset: () => void;
}) {
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const effective = value.text?.trim() ? value.text : meta.default;
  const previewVars = {
    ...meta.preview,
    negocio: businessName || meta.preview.negocio,
  };
  const preview = renderTemplate(effective, previewVars);

  const insertPlaceholder = (ph: string) => {
    const el = textareaRef.current;
    const current = value.text || meta.default;
    if (!el) {
      onChange({ text: current + ph });
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + ph + current.slice(end);
    onChange({ text: next });
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + ph.length;
      el.setSelectionRange(pos, pos);
    });
  };

  return (
    <Card style={{ padding: 20 }}>
      <div
        className="flex items-start"
        style={{ gap: 12, marginBottom: 12 }}
      >
        <div className="flex-1 min-w-0">
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: "var(--text-primary)",
            }}
          >
            {meta.label}
          </div>
          <div
            style={{
              fontSize: 12,
              color: "var(--text-muted)",
              marginTop: 2,
            }}
          >
            {meta.description}
          </div>
        </div>
        <label
          className="flex items-center"
          style={{ gap: 8, fontSize: 12, color: "var(--text-secondary)" }}
        >
          <input
            type="checkbox"
            checked={value.enabled}
            onChange={(e) => onChange({ enabled: e.target.checked })}
          />
          <Badge variant={MESSAGE_ENABLED_VARIANT[value.enabled ? "enabled" : "disabled"]}>
            {value.enabled ? "Ativa" : "Desativada"}
          </Badge>
        </label>
      </div>

      {cloudConnected && cloud && onSubmitMeta && (
        <NativeMetaStatus
          cloud={cloud}
          busy={!!submittingMeta}
          onSubmit={onSubmitMeta}
        />
      )}

      {meta.key === "booking_reminder" && value.enabled && (
        <div
          className="flex flex-col"
          style={{ gap: 10, marginBottom: 12 }}
        >
          <label
            className="flex items-center"
            style={{ gap: 8, fontSize: 13, color: "var(--text-secondary)" }}
          >
            <span style={{ minWidth: 140 }}>1º envio (horas antes)</span>
            <input
              type="number"
              min={1}
              max={168}
              value={value.hours1 ?? 24}
              onChange={(e) => {
                const n = Math.min(168, Math.max(1, Number(e.target.value) || 1));
                onChange({ hours1: n });
              }}
              style={{
                width: 72,
                height: 32,
                padding: "0 8px",
                fontSize: 13,
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-control)",
                background: "var(--bg-base)",
                color: "var(--text-primary)",
              }}
            />
          </label>
          <label
            className="flex items-center"
            style={{ gap: 8, fontSize: 13, color: "var(--text-secondary)", flexWrap: "wrap" }}
          >
            <input
              type="checkbox"
              checked={value.secondEnabled !== false}
              onChange={(e) => onChange({ secondEnabled: e.target.checked })}
            />
            <span>2º envio (horas antes)</span>
            <input
              type="number"
              min={1}
              max={168}
              disabled={value.secondEnabled === false}
              value={value.hours2 ?? 1}
              onChange={(e) => {
                const n = Math.min(168, Math.max(1, Number(e.target.value) || 1));
                onChange({ hours2: n });
              }}
              style={{
                width: 72,
                height: 32,
                padding: "0 8px",
                fontSize: 13,
                border: "1px solid var(--border-strong)",
                borderRadius: "var(--radius-control)",
                background: "var(--bg-base)",
                color: "var(--text-primary)",
                opacity: value.secondEnabled === false ? 0.5 : 1,
              }}
            />
          </label>
        </div>
      )}

      <WelcomeEditor
        meta={meta}
        value={value}
        preview={preview}
        textareaRef={textareaRef}
        insertPlaceholder={insertPlaceholder}
        onChange={onChange}
        onReset={onReset}
      />
    </Card>
  );
}

function WelcomeEditor({
  meta,
  value,
  preview,
  textareaRef,
  insertPlaceholder,
  onChange,
  onReset,
  forceEdit,
}: {
  meta: (typeof MESSAGE_DEFAULTS)[MessageKey];
  value: DraftItem;
  preview: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  insertPlaceholder: (ph: string) => void;
  onChange: (patch: Partial<DraftItem>) => void;
  onReset: () => void;
  forceEdit?: boolean;
}) {
  const active = forceEdit || value.enabled;
  return (
      <div
        className="grid"
        style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}
      >
        <div>
          <textarea
            ref={textareaRef}
            style={{ ...textareaStyle, minHeight: 140, opacity: active ? 1 : 0.6 }}
            value={value.text || meta.default}
            onChange={(e) => onChange({ text: e.target.value })}
            disabled={!active}
            placeholder={meta.default}
          />
          <div
            className="flex items-center"
            style={{ flexWrap: "wrap", gap: 6, marginTop: 8 }}
          >
            {meta.placeholders.map((ph) => (
              <button
                key={ph}
                type="button"
                onClick={() => insertPlaceholder(ph)}
                disabled={!active}
                style={{
                  fontSize: 11,
                  padding: "3px 8px",
                  borderRadius: "var(--radius-pill)",
                  border: "1px solid var(--border)",
                  background: "var(--bg-overlay)",
                  color: "var(--text-secondary)",
                  cursor: active ? "pointer" : "not-allowed",
                  fontFamily: "monospace",
                }}
                title={`Inserir ${ph}`}
              >
                {ph}
              </button>
            ))}
            <button
              type="button"
              onClick={onReset}
              style={{
                fontSize: 11,
                padding: "3px 8px",
                borderRadius: "var(--radius-pill)",
                border: "1px solid var(--border)",
                background: "transparent",
                color: "var(--text-muted)",
                cursor: "pointer",
                marginLeft: "auto",
              }}
            >
              Restaurar padrão
            </button>
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: 11,
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "var(--text-muted)",
              marginBottom: 6,
            }}
          >
            Preview
          </div>
          <div
            style={{
              minHeight: 140,
              padding: 12,
              borderRadius: "var(--radius-card)",
              background: "color-mix(in oklab, var(--brand-400) 6%, var(--bg-overlay))",
              border: "1px solid var(--border)",
              fontSize: 13,
              color: "var(--text-primary)",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily:
                "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
              opacity: active ? 1 : 0.6,
            }}
          >
            {preview}
          </div>
        </div>
      </div>
  );
}

function NativeMetaStatus({
  cloud,
  busy,
  onSubmit,
}: {
  cloud: NativeMetaTemplateUi;
  busy: boolean;
  onSubmit: () => void;
}) {
  const needsResend = cloud.sourceChanged && cloud.status !== "not_sent";
  const label =
    cloud.status === "pending" && !needsResend
      ? "Em análise"
      : cloud.status === "approved" && !needsResend
        ? "Aprovado — já envia"
        : cloud.status === "rejected"
          ? "Recusado"
          : cloud.status === "paused"
            ? "Pausado"
            : cloud.status === "not_sent"
              ? null
              : "Texto novo";
  const action =
    cloud.status === "pending" && !needsResend
      ? null
      : cloud.status === "approved" && !needsResend
        ? null
        : needsResend
          ? "Pedir de novo"
          : cloud.status === "rejected" || cloud.status === "paused"
            ? "Pedir de novo"
            : "Pedir análise";
  const badgeVariant =
    cloud.status === "approved" && !needsResend
      ? "success"
      : cloud.status === "pending" && !needsResend
        ? "warning"
        : cloud.status === "rejected"
          ? "danger"
          : "neutral";

  return (
    <div
      className="flex flex-col"
      style={{ gap: 6, marginBottom: 12 }}
    >
      <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
        {label && <Badge variant={badgeVariant as "success" | "warning" | "danger" | "neutral"}>{label}</Badge>}
        {action && (
          <button
            type="button"
            disabled={busy}
            onClick={onSubmit}
            style={{
              height: 28,
              padding: "0 10px",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border-strong)",
              background: "var(--bg-surface)",
              color: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 500,
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {busy ? "Enviando…" : action}
          </button>
        )}
      </div>
      {cloud.status === "rejected" && cloud.rejectionReason && (
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{cloud.rejectionReason}</div>
      )}
    </div>
  );
}
