import { createFileRoute } from "@tanstack/react-router";
import {
  SettingsLayout,
  buttonPrimary,
  buttonSecondary,
} from "@/features/settings/settings-layout";
import { ManagerOnly } from "@/components/manager-only";
import { useWorkspaceKnowledge } from "@/features/settings/workspace/use-workspace-knowledge";
import { WorkspaceKnowledgeForm } from "@/features/settings/workspace/workspace-knowledge-form";

export const Route = createFileRoute("/_authenticated/settings/knowledge")({
  component: () => (
    <ManagerOnly>
      <KnowledgeSettingsPage />
    </ManagerOnly>
  ),
});

function KnowledgeSettingsPage() {
  const state = useWorkspaceKnowledge();
  const { t, saving, handleSave } = state;

  return (
    <SettingsLayout
      title={t("settingsKnowledge.title")}
      description={t("settingsKnowledge.description")}
      footer={
        <>
          <button type="button" style={buttonSecondary}>
            {t("common.cancel")}
          </button>
          <button type="button" style={buttonPrimary} onClick={() => void handleSave()} disabled={saving}>
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </>
      }
    >
      <WorkspaceKnowledgeForm state={state} />
    </SettingsLayout>
  );
}
