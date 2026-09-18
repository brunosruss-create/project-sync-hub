import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { HintCallout } from "@/components/field-hint";
import { YesNoCatalogEditor } from "@/components/yes-no-catalog-editor";
import { YesNoToggle } from "@/components/toggle-row";
import { FieldGroup, inputStyle, buttonSecondary } from "@/features/settings/settings-layout";
import { GENERAL_INFO_LABELS, GENERAL_INFO_NOTE_PLACEHOLDERS } from "@/lib/general-info-labels";
import type { useWorkspaceKnowledge } from "./use-workspace-knowledge";

type Props = { state: ReturnType<typeof useWorkspaceKnowledge> };

const linkStyle = {
  fontWeight: 600,
  color: "var(--brand-400)",
  textDecoration: "none",
} as const;

export function WorkspaceKnowledgeForm({ state }: Props) {
  const {
    t,
    visibleGeneralInfoKeys,
    generalInfo,
    generalInfoNotes,
    handleChangeGeneralInfoValue,
    handleChangeGeneralInfoNote,
    handleRemoveGeneralInfoKey,
    handleAddGeneralInfoKey,
    customFacts,
    customFactsMax,
    customFactsAtLimit,
    newCustomFactLabel,
    setNewCustomFactLabel,
    addCustomFact,
    removeCustomFact,
    changeCustomFactValue,
    changeCustomFactNote,
  } = state;

  return (
    <>
      <HintCallout>
        {t("settingsKnowledge.introBefore")}{" "}
        <Link to="/settings/workspace" style={linkStyle}>
          {t("settingsNav.workspace")}
        </Link>
        . {t("settingsKnowledge.introMiddle")}{" "}
        <Link to="/ai-agent" style={linkStyle}>
          {t("settingsKnowledge.aiBehaviorLink")}
        </Link>
        {t("settingsKnowledge.introAfter")}
      </HintCallout>

      <div
        style={{
          marginTop: 12,
          padding: 14,
          borderRadius: "var(--radius-card)",
          border: "1px solid var(--border)",
          background: "var(--bg-overlay)",
          fontSize: 12,
          lineHeight: 1.55,
          color: "var(--text-muted)",
        }}
      >
        <div style={{ fontWeight: 600, color: "var(--text-primary)", marginBottom: 8 }}>
          {t("settingsKnowledge.compareTitle")}
        </div>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li style={{ marginBottom: 6 }}>{t("settingsKnowledge.compareFaq")}</li>
          <li>{t("settingsKnowledge.compareAgent")}</li>
        </ul>
        <Link to="/ai-agent" style={{ ...linkStyle, display: "inline-block", marginTop: 10 }}>
          {t("settingsKnowledge.compareAgentLink")} →
        </Link>
      </div>

      <FieldGroup label={t("workspace.generalInfo")}>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: -4 }}>
          {t("workspace.generalInfoHint")}
        </p>
        <YesNoCatalogEditor
          includedKeys={visibleGeneralInfoKeys}
          values={generalInfo}
          notes={generalInfoNotes}
          notePlaceholders={GENERAL_INFO_NOTE_PLACEHOLDERS}
          labels={GENERAL_INFO_LABELS}
          onChangeValue={handleChangeGeneralInfoValue}
          onChangeNote={handleChangeGeneralInfoNote}
          onRemove={handleRemoveGeneralInfoKey}
          onAdd={handleAddGeneralInfoKey}
          emptyText={t("workspace.generalInfoEmpty")}
        />

        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <div className="flex items-center justify-between gap-2 flex-wrap" style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{t("workspace.customInfo")}</div>
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("settingsKnowledge.customFactsCounter", {
                current: customFacts.length,
                max: customFactsMax,
              })}
            </span>
          </div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
            {t("settingsKnowledge.customFactsLimitHint")}
          </p>
          {customFacts.length > 0 ? (
            <div>
              {customFacts.map((f) => (
                <div
                  key={f.id}
                  style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}
                >
                  <div className="flex items-center gap-2">
                    <div style={{ flex: 1, fontSize: 13, fontWeight: 500 }}>{f.label}</div>
                    <YesNoToggle value={f.value} onChange={(v) => changeCustomFactValue(f.id, v)} />
                    <button
                      type="button"
                      onClick={() => removeCustomFact(f.id)}
                      title={t("common.remove")}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "var(--radius-pill)",
                        border: "1px solid var(--border)",
                        background: "transparent",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {f.value === true && (
                    <input
                      style={{
                        height: 30,
                        padding: "0 10px",
                        borderRadius: "var(--radius-control)",
                        border: "1px solid var(--border)",
                        background: "var(--bg-surface)",
                        color: "var(--text-primary)",
                        fontSize: 12,
                        outline: "none",
                        width: "100%",
                        marginTop: 6,
                      }}
                      placeholder={t("workspace.customInfoNote")}
                      value={f.note ?? ""}
                      onChange={(e) => changeCustomFactNote(f.id, e.target.value)}
                      maxLength={140}
                    />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("workspace.customInfoEmpty")}
            </p>
          )}
          {customFactsAtLimit && (
            <p style={{ fontSize: 12, color: "var(--danger)", marginTop: 8 }}>
              {t("settingsKnowledge.customFactsLimit")}
            </p>
          )}
          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <input
              style={{ ...inputStyle, flex: 1 }}
              placeholder={t("workspace.customInfoPlaceholder")}
              value={newCustomFactLabel}
              disabled={customFactsAtLimit}
              onChange={(e) => setNewCustomFactLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomFact();
                }
              }}
            />
            <button
              type="button"
              style={{
                ...buttonSecondary,
                opacity: customFactsAtLimit ? 0.5 : 1,
                cursor: customFactsAtLimit ? "not-allowed" : "pointer",
              }}
              disabled={customFactsAtLimit}
              onClick={addCustomFact}
            >
              + {t("common.add")}
            </button>
          </div>
        </div>
      </FieldGroup>
    </>
  );
}
