import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { BadgeCheck, ChevronDown, CircleSlash, Hand, Sparkles, UserRoundCheck } from "lucide-react";
import {
  dismissLeadSuggestionFn,
  reactivateFollowupFn,
  setLeadStatusFn,
} from "@/lib/lead-followup.functions";
import { notify } from "@/lib/notify";
import { useLocale } from "@/i18n/locale-provider";
import type { ContactCard as Contact } from "./data";

// Qualificação do lead: o VENDEDOR decide (botões aqui); a IA só sugere.
// "customer" é automático (agendou ou comprou) e não aparece como opção.

type LeadStatus = NonNullable<Contact["lead_status"]>;
type Patch = Partial<Contact>;

const META = {
  new: { color: "#94A3B8", labelKey: "inbox.lead.new", Icon: Sparkles },
  qualified: { color: "#10B981", labelKey: "inbox.lead.qualified", Icon: BadgeCheck },
  disqualified: { color: "#EF4444", labelKey: "inbox.lead.disqualified", Icon: CircleSlash },
  customer: { color: "#6366F1", labelKey: "inbox.lead.customer", Icon: UserRoundCheck },
} as const satisfies Record<LeadStatus, { color: string; labelKey: string; Icon: unknown }>;

const DISQUALIFY_REASONS = [
  "inbox.lead.reason.curious",
  "inbox.lead.reason.outOfArea",
  "inbox.lead.reason.notOffered",
  "inbox.lead.reason.onlyParts",
  "inbox.lead.reason.noBudget",
  "inbox.lead.reason.wrongNumber",
] as const;

function statusOf(c: Contact): LeadStatus {
  return c.lead_status ?? "new";
}

/** Selo pequeno para o card do kanban. "Novo" não aparece (é o padrão). */
export function LeadStatusChip({ contact }: { contact: Contact }) {
  const { t } = useLocale();
  const s = statusOf(contact);
  if (s === "new") return null;
  const m = META[s];
  return (
    <span
      title={contact.lead_status_reason ?? undefined}
      className="inline-flex items-center"
      style={{
        gap: 3,
        height: 16,
        padding: "0 6px",
        borderRadius: "var(--radius-pill)",
        fontSize: 10,
        fontWeight: 600,
        color: m.color,
        background: `color-mix(in oklab, ${m.color} 12%, transparent)`,
        flexShrink: 0,
      }}
    >
      <m.Icon size={10} aria-hidden />
      {t(m.labelKey)}
    </span>
  );
}

/**
 * Seletor do status no cabeçalho da conversa. Desqualificar pede motivo
 * (lista curta + texto livre). Cliente é automático: aparece, mas não se marca.
 */
export function LeadStatusControl({
  contact,
  onUpdate,
}: {
  contact: Contact;
  onUpdate?: (patch: Patch) => void;
}) {
  const { t } = useLocale();
  const setFn = useServerFn(setLeadStatusFn);
  const [open, setOpen] = React.useState(false);
  const [askReason, setAskReason] = React.useState(false);
  const [other, setOther] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const wrapRef = React.useRef<HTMLDivElement | null>(null);
  const current = statusOf(contact);
  const m = META[current];

  React.useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function close() {
    setOpen(false);
    setAskReason(false);
    setOther("");
  }

  const apply = async (status: "new" | "qualified" | "disqualified", reason?: string) => {
    setBusy(true);
    try {
      const r = await setFn({ data: { contactId: contact.id, status, reason: reason ?? null } });
      if (!r.ok) throw new Error("not ok");
      onUpdate?.({
        lead_status: status,
        lead_status_reason: reason ?? null,
        lead_status_source: "human",
        lead_suggestion: null,
        lead_suggestion_reason: null,
        lead_suggestion_skipped: false,
      });
      close();
    } catch {
      notify.error(t("inbox.lead.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const item = (label: string, onClick: () => void, color?: string, active?: boolean) => (
    <button
      type="button"
      disabled={busy || active}
      onClick={onClick}
      className="flex items-center"
      style={{
        gap: 8,
        width: "100%",
        padding: "7px 8px",
        background: active ? "var(--bg-overlay)" : "transparent",
        border: 0,
        borderRadius: "var(--radius-control)",
        color: active ? "var(--text-muted)" : "var(--text-primary)",
        fontSize: 12,
        textAlign: "left",
        cursor: active ? "default" : "pointer",
      }}
    >
      {color ? (
        <span
          aria-hidden
          style={{ width: 7, height: 7, borderRadius: 99, background: color, flexShrink: 0 }}
        />
      ) : null}
      <span className="truncate" style={{ flex: 1 }}>
        {label}
      </span>
    </button>
  );

  return (
    <div ref={wrapRef} style={{ position: "relative", flexShrink: 0 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={contact.lead_status_reason ?? t("inbox.lead.title")}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex items-center"
        style={{
          gap: 5,
          maxWidth: 140,
          height: 24,
          padding: "0 8px 0 7px",
          borderRadius: "var(--radius-pill)",
          border: `1px solid color-mix(in oklab, ${m.color} 45%, var(--border))`,
          background: `color-mix(in oklab, ${m.color} 12%, transparent)`,
          color: "var(--text-primary)",
          fontSize: 11,
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        <m.Icon size={11} aria-hidden style={{ color: m.color, flexShrink: 0 }} />
        <span className="truncate">{t(m.labelKey)}</span>
        <ChevronDown size={11} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
      </button>

      {open ? (
        <div
          role="menu"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            right: 0,
            width: 230,
            background: "var(--bg-surface)",
            border: "1px solid var(--border-strong)",
            borderRadius: "var(--radius-card)",
            boxShadow: "0 12px 28px rgba(0,0,0,0.22)",
            padding: 4,
            zIndex: 80,
          }}
        >
          {!askReason ? (
            <>
              <div style={{ padding: "6px 8px 4px", fontSize: 11, color: "var(--text-muted)" }}>
                {t("inbox.lead.title")}
              </div>
              {item(
                t("inbox.lead.qualified"),
                () => void apply("qualified"),
                META.qualified.color,
                current === "qualified",
              )}
              {item(
                t("inbox.lead.disqualified") + "…",
                () => setAskReason(true),
                META.disqualified.color,
                current === "disqualified",
              )}
              {current !== "new" && current !== "customer"
                ? item(t("inbox.lead.backToNew"), () => void apply("new"), META.new.color)
                : null}
              {current === "customer" ? (
                <div style={{ padding: "6px 8px", fontSize: 11, color: "var(--text-muted)" }}>
                  {t("inbox.lead.customerAuto")}
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div style={{ padding: "6px 8px 4px", fontSize: 11, color: "var(--text-muted)" }}>
                {t("inbox.lead.reasonTitle")}
              </div>
              {DISQUALIFY_REASONS.map((k) => (
                <React.Fragment key={k}>
                  {item(t(k), () => void apply("disqualified", t(k)))}
                </React.Fragment>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (other.trim()) void apply("disqualified", other.trim());
                }}
                className="flex items-center"
                style={{ gap: 4, padding: "4px 4px 2px" }}
              >
                <input
                  value={other}
                  onChange={(e) => setOther(e.target.value)}
                  placeholder={t("inbox.lead.reasonOther")}
                  maxLength={300}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 28,
                    padding: "0 8px",
                    fontSize: 12,
                    borderRadius: "var(--radius-control)",
                    border: "1px solid var(--border)",
                    background: "var(--bg-surface)",
                    color: "var(--text-primary)",
                  }}
                />
                <button
                  type="submit"
                  disabled={busy || !other.trim()}
                  style={{
                    height: 28,
                    padding: "0 10px",
                    fontSize: 11,
                    fontWeight: 600,
                    borderRadius: "var(--radius-control)",
                    border: 0,
                    background: META.disqualified.color,
                    color: "#fff",
                    cursor: other.trim() ? "pointer" : "default",
                    opacity: other.trim() ? 1 : 0.5,
                  }}
                >
                  {t("inbox.lead.confirm")}
                </button>
              </form>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Faixa acima da caixa de mensagem com o que a IA quer que o vendedor veja:
 *  - cliente pediu para não ser contatado (follow-up desligado) → Reativar;
 *  - sugestão de status → Aceitar / Ignorar;
 *  - tentativa leve pulada pela IA → Aceitar / Enviar mesmo assim.
 * Nada aqui muda o status sem o clique do vendedor.
 */
export function LeadSuggestionBar({
  contact,
  onUpdate,
}: {
  contact: Contact;
  onUpdate?: (patch: Patch) => void;
}) {
  const { t } = useLocale();
  const setFn = useServerFn(setLeadStatusFn);
  const dismissFn = useServerFn(dismissLeadSuggestionFn);
  const reactivateFn = useServerFn(reactivateFollowupFn);
  const [busy, setBusy] = React.useState(false);

  const run = async (fn: () => Promise<{ ok: boolean }>, patch: Patch) => {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.ok) throw new Error("not ok");
      onUpdate?.(patch);
    } catch {
      notify.error(t("inbox.lead.saveFail"));
    } finally {
      setBusy(false);
    }
  };

  const optedOut = !!contact.followup_opted_out_at;
  const suggestion = statusOf(contact) === "new" ? contact.lead_suggestion : null;
  const skipped = statusOf(contact) === "new" && !!contact.lead_suggestion_skipped;
  if (!optedOut && !suggestion && !skipped) return null;

  const clearSuggestion: Patch = {
    lead_suggestion: null,
    lead_suggestion_reason: null,
    lead_suggestion_skipped: false,
  };

  const box = (color: string, children: React.ReactNode) => (
    <div
      style={{
        margin: "0 12px 8px",
        padding: "8px 12px",
        borderRadius: "var(--radius-card)",
        border: `1px solid color-mix(in oklab, ${color} 35%, var(--border))`,
        background: `color-mix(in oklab, ${color} 7%, var(--bg-surface))`,
        flexShrink: 0,
      }}
    >
      {children}
    </div>
  );

  const pill = (label: string, onClick: () => void, primary?: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      style={{
        height: 26,
        padding: "0 10px",
        borderRadius: "var(--radius-pill)",
        fontSize: 11,
        fontWeight: 600,
        cursor: busy ? "wait" : "pointer",
        border: primary ? `1px solid ${primary}` : "1px solid var(--border)",
        background: primary ?? "transparent",
        color: primary ? "#fff" : "var(--text-secondary)",
      }}
    >
      {label}
    </button>
  );

  if (optedOut) {
    return box(
      "#F59E0B",
      <div className="flex items-center" style={{ gap: 8 }}>
        <Hand size={13} style={{ color: "#F59E0B", flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 12, color: "var(--text-secondary)" }}>
          {t("inbox.lead.optedOut")}
          {contact.followup_optout_text ? (
            <span style={{ color: "var(--text-muted)" }}> “{contact.followup_optout_text}”</span>
          ) : null}
        </span>
        {pill(t("inbox.lead.reactivate"), () =>
          run(() => reactivateFn({ data: { contactId: contact.id } }), {
            followup_opted_out_at: null,
            followup_optout_text: null,
          }),
        )}
      </div>,
    );
  }

  const target = suggestion ?? "disqualified";
  const color = META[target].color;
  return box(
    color,
    <>
      <div className="flex items-center" style={{ gap: 6, marginBottom: 6 }}>
        <Sparkles size={13} style={{ color: "var(--brand-400)", flexShrink: 0 }} />
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
          {t("inbox.lead.aiSuggests", { status: t(META[target].labelKey) })}
        </span>
      </div>
      {contact.lead_suggestion_reason ? (
        <p style={{ fontSize: 12, color: "var(--text-secondary)", margin: "0 0 4px" }}>
          {contact.lead_suggestion_reason}
        </p>
      ) : null}
      {skipped ? (
        <p style={{ fontSize: 11, color: "var(--text-muted)", margin: "0 0 6px" }}>
          {t("inbox.lead.skippedNote")}
        </p>
      ) : null}
      <div className="flex items-center justify-end" style={{ gap: 6, flexWrap: "wrap" }}>
        {skipped
          ? pill(t("inbox.lead.sendAnyway"), () =>
              run(
                () => dismissFn({ data: { contactId: contact.id, sendAttempt: true } }),
                clearSuggestion,
              ),
            )
          : pill(t("inbox.lead.ignore"), () =>
              run(() => dismissFn({ data: { contactId: contact.id } }), clearSuggestion),
            )}
        {pill(
          t("inbox.lead.accept"),
          () =>
            run(
              () =>
                setFn({
                  data: {
                    contactId: contact.id,
                    status: target,
                    reason: contact.lead_suggestion_reason || t("inbox.lead.byAi"),
                  },
                }),
              {
                ...clearSuggestion,
                lead_status: target,
                lead_status_reason: contact.lead_suggestion_reason ?? null,
                lead_status_source: "human",
              },
            ),
          color,
        )}
      </div>
    </>,
  );
}
