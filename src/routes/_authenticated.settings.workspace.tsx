import { createFileRoute } from "@tanstack/react-router";
import {
  SettingsLayout,
  buttonPrimary,
  buttonSecondary,
} from "@/features/settings/settings-layout";
import { ManagerOnly } from "@/components/manager-only";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useWorkspaceBusiness } from "@/features/settings/workspace/use-workspace-business";
import { WorkspaceBusinessForm } from "@/features/settings/workspace/workspace-business-form";

export const Route = createFileRoute("/_authenticated/settings/workspace")({
  component: () => (
    <ManagerOnly>
      <WorkspaceSettingsPage />
    </ManagerOnly>
  ),
});

function WorkspaceSettingsPage() {
  const state = useWorkspaceBusiness();
  const { t, saving, handleSave, confirmSwitch, setConfirmSwitch, persist } = state;

  return (
    <SettingsLayout
      title={t("workspace.title")}
      description={t("workspace.description")}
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
      <WorkspaceBusinessForm state={state} />

      <ConfirmDialog
        open={!!confirmSwitch}
        onClose={() => !saving && setConfirmSwitch(null)}
        onConfirm={() => void persist(true)}
        title={t("workspace.switchSegmentTitle", { name: confirmSwitch?.name ?? "" })}
        description={t("workspace.switchSegmentBody")}
        confirmLabel={t("workspace.switchSegmentConfirm")}
        destructive={false}
      />
    </SettingsLayout>
  );
}
