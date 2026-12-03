import * as React from "react";
import { Plus, Trash2, Check, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { notify } from "@/lib/notify";
import { supabase } from "@/integrations/supabase/client";
import { useLocale } from "@/i18n/locale-provider";
import {
  compareCategories,
  mapCategoryRow,
  parseSuggestedCategories,
  type ServiceCategory,
  type SuggestedCategory,
  type UnlistedPolicy,
} from "@/lib/service-categories";

export const CATEGORY_COLS = "id,name,scope,unlisted_policy,sort_order";

/** Carrega as categorias do workspace (lista vazia se a tabela não existir ainda). */
export function useServiceCategories(ownerId: string | null | undefined) {
  const [categories, setCategories] = React.useState<ServiceCategory[]>([]);
  React.useEffect(() => {
    if (!ownerId) return;
    let cancelled = false;
    void supabase
      .from("service_categories")
      .select(CATEGORY_COLS)
      .eq("owner_user_id", ownerId)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.warn("[service-categories] erro ao ler:", error.message);
          return;
        }
        setCategories(
          ((data ?? []) as Record<string, unknown>[]).map(mapCategoryRow).sort(compareCategories),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [ownerId]);
  return [categories, setCategories] as const;
}

type Draft = { id: string | null; name: string; scope: string; unlisted_policy: UnlistedPolicy };

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 34,
  padding: "0 10px",
  fontSize: 13,
  color: "var(--text-primary)",
  background: "var(--bg-base)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-control)",
  outline: "none",
  fontFamily: "inherit",
};

export function CategoriesModal({
  ownerId,
  categories,
  serviceCountById,
  onChange,
  onDeleted,
  onClose,
}: {
  ownerId: string;
  categories: ServiceCategory[];
  serviceCountById: Map<string, number>;
  onChange: (next: ServiceCategory[]) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState<ServiceCategory | null>(null);
  const [suggestions, setSuggestions] = React.useState<SuggestedCategory[]>([]);

  // Sugestões do segmento do workspace (ex.: Tapeçaria → Bancos, Teto…).
  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data: prof } = await supabase
        .from("profiles")
        .select("segment_id")
        .eq("id", ownerId)
        .maybeSingle();
      const segId = (prof as { segment_id?: string | null } | null)?.segment_id;
      if (!segId) return;
      const { data: seg } = await supabase
        .from("ai_segments")
        .select("suggested_categories")
        .eq("id", segId)
        .maybeSingle();
      if (cancelled) return;
      setSuggestions(
        parseSuggestedCategories(
          (seg as { suggested_categories?: unknown } | null)?.suggested_categories,
        ),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const existingNames = new Set(categories.map((c) => c.name.trim().toLowerCase()));
  const missingSuggestions = suggestions.filter(
    (s) => !existingNames.has(s.name.trim().toLowerCase()),
  );
  const nextOrder = categories.reduce((m, c) => Math.max(m, c.sort_order), -1) + 1;

  const errorMessage = (e: { code?: string; message: string }) =>
    e.code === "23505"
      ? t("serviceCategories.duplicate")
      : t("serviceCategories.saveFail", { error: e.message });

  const save = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      notify.error(t("serviceCategories.nameRequired"));
      return;
    }
    setSaving(true);
    const payload = {
      owner_user_id: ownerId,
      name: name.slice(0, 80),
      scope: draft.scope.trim().slice(0, 600),
      unlisted_policy: draft.unlisted_policy,
      updated_at: new Date().toISOString(),
    };
    const res = draft.id
      ? await supabase
          .from("service_categories")
          .update(payload)
          .eq("id", draft.id)
          .eq("owner_user_id", ownerId)
          .select(CATEGORY_COLS)
          .single()
      : await supabase
          .from("service_categories")
          .insert({ ...payload, sort_order: nextOrder })
          .select(CATEGORY_COLS)
          .single();
    setSaving(false);
    if (res.error) {
      notify.error(errorMessage(res.error));
      return;
    }
    const row = mapCategoryRow(res.data as Record<string, unknown>);
    onChange([...categories.filter((c) => c.id !== row.id), row].sort(compareCategories));
    setDraft(null);
    notify.success(t("serviceCategories.saved"));
  };

  const addSuggestions = async () => {
    if (missingSuggestions.length === 0) return;
    setSaving(true);
    const { data, error } = await supabase
      .from("service_categories")
      .insert(
        missingSuggestions.map((s, i) => ({
          owner_user_id: ownerId,
          name: s.name,
          scope: s.scope,
          unlisted_policy: s.unlisted_policy,
          sort_order: nextOrder + i,
        })),
      )
      .select(CATEGORY_COLS);
    setSaving(false);
    if (error) {
      notify.error(errorMessage(error));
      return;
    }
    const rows = ((data ?? []) as Record<string, unknown>[]).map(mapCategoryRow);
    onChange([...categories, ...rows].sort(compareCategories));
    notify.success(t("serviceCategories.suggestionsAdded", { n: rows.length }));
  };

  const remove = async (c: ServiceCategory) => {
    const { error } = await supabase
      .from("service_categories")
      .delete()
      .eq("id", c.id)
      .eq("owner_user_id", ownerId);
    if (error) {
      notify.error(t("serviceCategories.saveFail", { error: error.message }));
      return;
    }
    onChange(categories.filter((x) => x.id !== c.id));
    onDeleted(c.id);
    if (draft?.id === c.id) setDraft(null);
    notify.success(t("serviceCategories.deleted"));
  };

  return (
    <Modal
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t("serviceCategories.title")}
      description={t("serviceCategories.description")}
      size="lg"
      footer={
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common.close")}
        </Button>
      }
    >
      <div className="flex flex-col" style={{ gap: 12 }}>
        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          <Button
            type="button"
            size="sm"
            onClick={() =>
              setDraft({ id: null, name: "", scope: "", unlisted_policy: "not_offered" })
            }
            disabled={saving}
          >
            <Plus size={14} />
            {t("serviceCategories.add")}
          </Button>
          {missingSuggestions.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void addSuggestions()}
              disabled={saving}
              title={missingSuggestions.map((s) => s.name).join(", ")}
            >
              <Sparkles size={14} />
              {t("serviceCategories.useSuggestions", { n: missingSuggestions.length })}
            </Button>
          )}
        </div>

        {draft && !draft.id && (
          <CategoryEditor
            draft={draft}
            setDraft={setDraft}
            saving={saving}
            onSave={() => void save()}
            onCancel={() => setDraft(null)}
          />
        )}

        {categories.length === 0 && !draft && (
          <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "8px 0" }}>
            {t("serviceCategories.empty")}
          </div>
        )}

        {categories.map((c) =>
          draft?.id === c.id ? (
            <CategoryEditor
              key={c.id}
              draft={draft}
              setDraft={setDraft}
              saving={saving}
              onSave={() => void save()}
              onCancel={() => setDraft(null)}
            />
          ) : (
            <div
              key={c.id}
              role="button"
              tabIndex={0}
              onClick={() =>
                setDraft({
                  id: c.id,
                  name: c.name,
                  scope: c.scope,
                  unlisted_policy: c.unlisted_policy,
                })
              }
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setDraft({
                    id: c.id,
                    name: c.name,
                    scope: c.scope,
                    unlisted_policy: c.unlisted_policy,
                  });
                }
              }}
              className="flex items-start"
              style={{
                gap: 10,
                padding: "10px 12px",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-control)",
                cursor: "pointer",
              }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>{c.name}</span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {t("serviceCategories.servicesCount", { n: serviceCountById.get(c.id) ?? 0 })}
                  </span>
                  {c.unlisted_policy === "quote" && (
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        textTransform: "uppercase",
                        letterSpacing: "0.03em",
                        color: "var(--brand-400)",
                        background: "color-mix(in oklab, var(--brand-400) 12%, transparent)",
                        padding: "2px 6px",
                        borderRadius: "var(--radius-pill)",
                      }}
                    >
                      {t("serviceCategories.quoteBadge")}
                    </span>
                  )}
                </div>
                {c.scope && (
                  <div
                    style={{
                      marginTop: 2,
                      fontSize: 12,
                      color: "var(--text-muted)",
                      lineHeight: 1.4,
                    }}
                  >
                    {c.scope}
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label={t("common.delete")}
                onClick={(e) => {
                  e.stopPropagation();
                  setConfirmDelete(c);
                }}
                style={{ color: "var(--text-muted)", padding: 4 }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ),
        )}
      </div>

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) void remove(confirmDelete);
        }}
        title={t("common.delete")}
        description={t("serviceCategories.deleteConfirm", { name: confirmDelete?.name ?? "" })}
        confirmLabel={t("common.delete")}
        destructive
      />
    </Modal>
  );
}

function CategoryEditor({
  draft,
  setDraft,
  saving,
  onSave,
  onCancel,
}: {
  draft: Draft;
  setDraft: (d: Draft) => void;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useLocale();
  const label: React.CSSProperties = {
    fontSize: 11,
    color: "var(--text-muted)",
    textTransform: "uppercase",
    letterSpacing: "0.05em",
  };
  return (
    <div
      className="flex flex-col"
      style={{
        gap: 10,
        padding: 12,
        border: "1px solid var(--brand-400)",
        borderRadius: "var(--radius-control)",
        background: "var(--bg-overlay)",
      }}
    >
      <label className="flex flex-col" style={{ gap: 4 }}>
        <span style={label}>{t("serviceCategories.name")}</span>
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value.slice(0, 80) })}
          placeholder={t("serviceCategories.namePh")}
          style={inputStyle}
          autoFocus
        />
      </label>
      <label className="flex flex-col" style={{ gap: 4 }}>
        <span style={label}>{t("serviceCategories.scope")}</span>
        <textarea
          value={draft.scope}
          onChange={(e) => setDraft({ ...draft, scope: e.target.value.slice(0, 600) })}
          placeholder={t("serviceCategories.scopePh")}
          rows={2}
          style={{ ...inputStyle, height: "auto", padding: "8px 10px", resize: "vertical" }}
        />
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
          {t("serviceCategories.scopeHint")}
        </span>
      </label>
      <div className="flex flex-col" style={{ gap: 6 }}>
        <span style={label}>{t("serviceCategories.policy")}</span>
        {(["not_offered", "quote"] as UnlistedPolicy[]).map((p) => (
          <label
            key={p}
            className="flex items-start"
            style={{ gap: 8, fontSize: 13, cursor: "pointer" }}
          >
            <input
              type="radio"
              name="unlisted_policy"
              checked={draft.unlisted_policy === p}
              onChange={() => setDraft({ ...draft, unlisted_policy: p })}
              style={{ marginTop: 3 }}
            />
            <span>
              <span style={{ fontWeight: 500 }}>
                {p === "quote"
                  ? t("serviceCategories.policyQuote")
                  : t("serviceCategories.policyNotOffered")}
              </span>
              <span style={{ display: "block", fontSize: 11, color: "var(--text-muted)" }}>
                {p === "quote"
                  ? t("serviceCategories.policyQuoteHint")
                  : t("serviceCategories.policyNotOfferedHint")}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="flex justify-end" style={{ gap: 8 }}>
        <Button type="button" size="sm" variant="outline" onClick={onCancel} disabled={saving}>
          {t("common.cancel")}
        </Button>
        <Button type="button" size="sm" onClick={onSave} disabled={saving}>
          <Check size={14} />
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
