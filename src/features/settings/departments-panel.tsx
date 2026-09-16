import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Building2, Trash2, Users } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Field, inputStyle, card } from "@/features/settings/settings-layout";
import {
  listDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
  type Department,
} from "@/lib/departments.functions";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { UpgradeCta } from "@/features/settings/upgrade-cta";
import { useLocale } from "@/i18n/locale-provider";

/** Cores sugeridas — mesma paleta dos rótulos do Kanban. */
const CORES = ["#3654FF", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6", "#EC4899", "#64748B"];

type Editing = { mode: "create" } | { mode: "edit"; dept: Department } | null;

/** CRUD de departamentos — fica na página Equipe (transferência e rodízio). */
export function DepartmentsPanel() {
  const { t } = useLocale();
  const { caps } = useWorkspacePlan();
  const qc = useQueryClient();
  const listFn = useServerFn(listDepartments);
  const createFn = useServerFn(createDepartment);
  const updateFn = useServerFn(updateDepartment);
  const deleteFn = useServerFn(deleteDepartment);

  const [editing, setEditing] = React.useState<Editing>(null);
  const [confirmDelete, setConfirmDelete] = React.useState<Department | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["departments"],
    queryFn: () => listFn(),
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["departments"] });
    qc.invalidateQueries({ queryKey: ["team-members"] });
    qc.invalidateQueries({ queryKey: ["assignable-members"] });
  };

  const createM = useMutation({
    mutationFn: (input: { name: string; color: string | null }) => createFn({ data: input }),
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success(t("team.deptCreated"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("team.deptCreateFail")),
  });

  const updateM = useMutation({
    mutationFn: (input: { id: string; name?: string; color?: string | null; is_active?: boolean }) =>
      updateFn({ data: input }),
    onSuccess: () => {
      invalidate();
      setEditing(null);
      toast.success(t("team.deptUpdated"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("team.deptUpdateFail")),
  });

  const deleteM = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      invalidate();
      setConfirmDelete(null);
      toast.success(t("team.deptDeleted"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("team.deptDeleteFail")),
  });

  const departments = data ?? [];

  return (
    <section id="departamentos" style={{ marginTop: 28 }}>
      <div className="flex items-start justify-between" style={{ marginBottom: 12, gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("chrome.titles.departments")}</h2>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
            {t("team.deptHint")}
          </p>
        </div>
        {caps.departments ? (
          <Button onClick={() => setEditing({ mode: "create" })}>
            <Plus size={14} /> {t("team.newDept")}
          </Button>
        ) : (
          <div style={{ maxWidth: 280, textAlign: "right" }}>
            <UpgradeCta need="departments" />
          </div>
        )}
      </div>

      <div className="flex items-center" style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {isLoading
            ? t("common.loading")
            : departments.length === 1
              ? t("team.deptCountOne", { n: departments.length })
              : t("team.deptCountMany", { n: departments.length })}
        </div>
      </div>

      {error ? (
        <div style={{ ...card, borderColor: "#EF4444", color: "#EF4444", fontSize: 13 }}>
          {(error as any)?.message ?? t("reports.loadFail")}
        </div>
      ) : isLoading ? null : departments.length === 0 ? (
        <SharedEmptyState
          icon={<Building2 size={40} style={{ color: "var(--brand-400)" }} aria-hidden />}
          title={t("team.deptEmpty")}
          description={t("team.deptEmptyBody")}
          action={
            caps.departments
              ? { label: t("team.createDept"), onClick: () => setEditing({ mode: "create" }) }
              : undefined
          }
        />
      ) : (
        <div style={{ ...card, padding: 0 }}>
          {departments.map((d, i) => (
            <div
              key={d.id}
              className="flex items-center"
              style={{
                gap: 12,
                padding: "12px 14px",
                borderTop: i === 0 ? "none" : "1px solid var(--border)",
              }}
            >
              <span
                aria-hidden
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: "var(--radius-pill)",
                  background: d.color ?? "var(--text-muted)",
                  flexShrink: 0,
                }}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center" style={{ gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 500 }}>{d.name}</span>
                  {!d.is_active && <Badge variant="neutral">{t("team.inactive")}</Badge>}
                </div>
                <div
                  className="flex items-center"
                  style={{ gap: 4, marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}
                >
                  <Users size={12} aria-hidden />
                  {(d.member_count ?? 0) === 1
                    ? t("team.personOne", { n: d.member_count ?? 0 })
                    : t("team.personMany", { n: d.member_count ?? 0 })}
                </div>
              </div>

              {caps.departments ? (
              <>
              <button
                type="button"
                onClick={() => updateM.mutate({ id: d.id, is_active: !d.is_active })}
                style={{
                  height: 28,
                  padding: "0 12px",
                  borderRadius: "var(--radius-pill)",
                  border: "1px solid var(--border)",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {d.is_active ? t("team.deactivate") : t("team.reactivate")}
              </button>
              <button
                type="button"
                onClick={() => setEditing({ mode: "edit", dept: d })}
                style={{
                  height: 28,
                  padding: "0 12px",
                  borderRadius: "var(--radius-pill)",
                  border: "1px solid var(--border)",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {t("common.edit")}
              </button>
              <button
                type="button"
                aria-label={t("team.deleteDept", { name: d.name })}
                onClick={() => setConfirmDelete(d)}
                className="inline-flex items-center justify-center"
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: "var(--radius-pill)",
                  border: "none",
                  background: "transparent",
                  color: "#EF4444",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <Trash2 size={14} />
              </button>
              </>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {editing && (
        <DepartmentModal
          editing={editing}
          saving={createM.isPending || updateM.isPending}
          onClose={() => setEditing(null)}
          onSubmit={(v) => {
            if (editing.mode === "create") createM.mutate(v);
            else updateM.mutate({ id: editing.dept.id, ...v });
          }}
        />
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        title={t("team.deleteDeptTitle", { name: confirmDelete?.name ?? "" })}
        description={t("team.deleteDeptBody")}
        confirmLabel={t("common.delete")}
        destructive
        onConfirm={() => {
          if (confirmDelete) deleteM.mutate(confirmDelete.id);
        }}
        onClose={() => setConfirmDelete(null)}
      />
    </section>
  );
}

function DepartmentModal({
  editing,
  saving,
  onClose,
  onSubmit,
}: {
  editing: Exclude<Editing, null>;
  saving: boolean;
  onClose: () => void;
  onSubmit: (v: { name: string; color: string | null }) => void;
}) {
  const { t } = useLocale();
  const inicial = editing.mode === "edit" ? editing.dept : null;
  const [name, setName] = React.useState(inicial?.name ?? "");
  const [color, setColor] = React.useState<string | null>(inicial?.color ?? CORES[0]);

  const submit = () => {
    const limpo = name.trim();
    if (!limpo) {
      toast.error(t("team.deptNameRequired"));
      return;
    }
    onSubmit({ name: limpo, color });
  };

  return (
    <Modal
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title={editing.mode === "create" ? t("team.newDept") : t("team.editDept")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? t("common.saving") : t("inbox.saveShort")}
          </Button>
        </>
      }
    >
      <Field label={t("common.name")}>
        <input
          autoFocus
          style={inputStyle}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          placeholder={t("team.salesPh")}
        />
      </Field>

      <Field label={t("team.color")}>
        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          {CORES.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t("team.colorOf", { c })}
              onClick={() => setColor(c)}
              style={{
                width: 26,
                height: 26,
                borderRadius: "var(--radius-pill)",
                background: c,
                border: color === c ? "2px solid var(--text-primary)" : "2px solid transparent",
                cursor: "pointer",
              }}
            />
          ))}
        </div>
      </Field>
    </Modal>
  );
}
