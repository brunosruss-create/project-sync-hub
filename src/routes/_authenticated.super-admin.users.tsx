import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, MoreVertical, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  createWorkspaceUser,
  setUserRole,
  setUserBlocked,
  resetUserPassword,
} from "@/lib/super-admin-actions.functions";
import { adminCard, adminInput, adminBtn, adminBtnGhost } from "./_authenticated.super-admin";
import { ListPagination } from "@/components/list-pagination";
import { useListPagination } from "@/hooks/use-list-pagination";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";

export const Route = createFileRoute("/_authenticated/super-admin/users")({
  component: UsersAdmin,
});

type Role = "super_admin" | "manager" | "agent" | null;
type User = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
  role: Role;
  workspace_owner_id: string | null;
  workspace_owner_email: string | null;
  is_blocked: boolean;
};

const ROLE_META: Record<NonNullable<Role>, { label: string; variant: BadgeVariant }> = {
  super_admin: { label: "Super Admin", variant: "brand" },
  manager: { label: "Manager", variant: "success" },
  agent: { label: "Agente", variant: "warning" },
};

function UsersAdmin() {
  const [search, setSearch] = React.useState("");
  const [workspace, setWorkspace] = React.useState("all");
  const [role, setRole] = React.useState<"all" | NonNullable<Role>>("all");
  const [formOpen, setFormOpen] = React.useState(false);

  const { data: items = [], isLoading, error } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: async (): Promise<User[]> => {
      const { data, error } = await supabase.rpc("admin_list_users");
      if (error) throw error;
      return (data ?? []) as User[];
    },
  });

  const workspaces = Array.from(
    new Set(items.map((u) => u.workspace_owner_email).filter(Boolean) as string[]),
  );
  const workspaceChoices = Array.from(
    new Map(
      items
        .filter((u) => u.workspace_owner_id && u.workspace_owner_email)
        .map((u) => [u.workspace_owner_id!, u.workspace_owner_email!]),
    ).entries(),
  ).map(([id, email]) => ({ id, email }));

  const filtered = items.filter((u) => {
    if (workspace !== "all" && u.workspace_owner_email !== workspace) return false;
    if (role !== "all" && u.role !== role) return false;
    if (search && !`${u.full_name ?? ""} ${u.email ?? ""}`.toLowerCase().includes(search.toLowerCase()))
      return false;
    return true;
  });

  const { page, totalPages, pageItems, setPage, total, showPager } = useListPagination(
    filtered,
    `${search}|${workspace}|${role}`,
  );

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 600 }}>Usuários</h2>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
            {isLoading
              ? "Carregando…"
              : `${filtered.length} de ${items.length} usuários da plataforma.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen((v) => !v)}
          style={formOpen ? adminBtnGhost : adminBtn}
          className="inline-flex items-center"
        >
          {formOpen ? (
            "Fechar"
          ) : (
            <>
              <Plus size={14} style={{ marginRight: 6 }} />
              Novo usuário
            </>
          )}
        </button>
      </div>

      {formOpen && (
        <CreateUserForm
          workspaces={workspaceChoices}
          preferredEmail={workspace === "all" ? null : workspace}
          onDone={() => setFormOpen(false)}
        />
      )}

      <div className="flex gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-1" style={{ minWidth: 240, ...adminInput, padding: "0 10px" }}>
          <Search size={14} style={{ color: "var(--text-muted)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou email…"
            style={{ flex: 1, border: 0, background: "transparent", color: "var(--text-primary)", fontSize: 13, outline: 0 }}
          />
        </div>
        <select style={adminInput} value={workspace} onChange={(e) => setWorkspace(e.target.value)}>
          <option value="all">Todos workspaces</option>
          {workspaces.map((w) => <option key={w}>{w}</option>)}
        </select>
        <select style={adminInput} value={role} onChange={(e) => setRole(e.target.value as never)}>
          <option value="all">Todas roles</option>
          {Object.entries(ROLE_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>

      {error ? (
        <div style={{ ...adminCard, color: "#F87171" }}>
          Erro ao carregar usuários: {(error as Error).message}
        </div>
      ) : (
        <div style={{ ...adminCard, padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "var(--bg-overlay)", color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <th style={th}>Usuário</th>
                <th style={th}>Workspace</th>
                <th style={th}>Role</th>
                <th style={th}>Criado</th>
                <th style={th}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && !isLoading ? (
                <tr>
                  <td colSpan={5} style={{ padding: 0 }}>
                    <SharedEmptyState title="Nenhum usuário encontrado." />
                  </td>
                </tr>
              ) : (
                pageItems.map((u) => <UserRow key={u.user_id} u={u} />)
              )}
            </tbody>
          </table>
          {showPager && (
            <ListPagination
              page={page}
              totalPages={totalPages}
              total={total}
              onPage={setPage}
            />
          )}
        </div>
      )}
    </div>
  );
}

function CreateUserForm({
  workspaces,
  preferredEmail,
  onDone,
}: {
  workspaces: Array<{ id: string; email: string }>;
  preferredEmail: string | null;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const createFn = useServerFn(createWorkspaceUser);
  const defaultOwner =
    workspaces.find((w) => w.email === preferredEmail)?.id ?? workspaces[0]?.id ?? "";
  const [ownerId, setOwnerId] = React.useState(defaultOwner);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [memberRole, setMemberRole] = React.useState<"agent" | "manager">("agent");

  React.useEffect(() => {
    setOwnerId(defaultOwner);
  }, [defaultOwner]);

  const createMut = useMutation({
    mutationFn: () =>
      createFn({
        data: {
          ownerId,
          email,
          password,
          full_name: fullName,
          role: memberRole,
        },
      }),
    onSuccess: () => {
      toast.success("Usuário criado. Já pode entrar com e-mail e senha.");
      setFullName("");
      setEmail("");
      setPassword("");
      setMemberRole("agent");
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      qc.invalidateQueries({ queryKey: ["admin", "workspaces"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ownerId) {
          toast.error("Escolha o workspace.");
          return;
        }
        createMut.mutate();
      }}
      style={{ ...adminCard, display: "flex", flexDirection: "column", gap: 10 }}
    >
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
        Entra direto no workspace escolhido. Sem convite.
      </p>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        Workspace
        <select
          required
          value={ownerId}
          onChange={(e) => setOwnerId(e.target.value)}
          style={adminInput}
        >
          {workspaces.length === 0 && <option value="">Nenhum workspace</option>}
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.email}
            </option>
          ))}
        </select>
      </label>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        Nome
        <input required value={fullName} onChange={(e) => setFullName(e.target.value)} style={adminInput} />
      </label>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        E-mail
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={adminInput}
        />
      </label>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        Senha
        <input
          required
          type="password"
          minLength={6}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={adminInput}
        />
      </label>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        Papel
        <select
          value={memberRole}
          onChange={(e) => setMemberRole(e.target.value as "agent" | "manager")}
          style={adminInput}
        >
          <option value="agent">Agente</option>
          <option value="manager">Manager</option>
        </select>
      </label>
      <button
        type="submit"
        disabled={createMut.isPending}
        style={{ ...adminBtn, alignSelf: "flex-start", opacity: createMut.isPending ? 0.6 : 1 }}
      >
        {createMut.isPending ? "Criando…" : "Criar"}
      </button>
    </form>
  );
}

function UserRow({ u }: { u: User }) {
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const meta = u.role ? ROLE_META[u.role] : { label: "—", variant: "neutral" as BadgeVariant };
  const roleFn = useServerFn(setUserRole);
  const blockFn = useServerFn(setUserBlocked);
  const resetFn = useServerFn(resetUserPassword);

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin", "users"] });

  const handleRole = async (r: "super_admin" | "manager" | "agent") => {
    setOpen(false);
    try {
      await roleFn({ data: { userId: u.user_id, role: r } });
      toast.success(`Role atualizado para ${ROLE_META[r].label}`);
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleReset = async () => {
    setOpen(false);
    if (!confirm(`Enviar email de redefinição de senha para ${u.email}?`)) return;
    try {
      await resetFn({ data: { userId: u.user_id } });
      toast.success(`Email enviado para ${u.email}`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const handleBlock = async () => {
    setOpen(false);
    const blocking = !u.is_blocked;
    if (blocking && !confirm(`Bloquear acesso de ${u.full_name ?? u.email}?`)) return;
    try {
      await blockFn({ data: { userId: u.user_id, blocked: blocking } });
      toast.success(blocking ? "Usuário bloqueado" : "Usuário desbloqueado");
      refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <tr style={{ borderTop: "1px solid var(--border)", opacity: u.is_blocked ? 0.55 : 1 }}>
      <td style={td}>
        <div style={{ fontWeight: 500, display: "flex", gap: 6, alignItems: "center" }}>
          {u.full_name ?? "—"}
          {u.is_blocked && <Badge variant="danger">Bloqueado</Badge>}
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{u.email ?? "—"}</div>
      </td>
      <td style={td}>{u.workspace_owner_email ?? "—"}</td>
      <td style={td}>
        <Badge variant={meta.variant}>{meta.label}</Badge>
      </td>
      <td style={{ ...td, color: "var(--text-muted)" }}>
        {new Date(u.created_at).toLocaleDateString("pt-BR")}
      </td>
      <td style={td}>
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setOpen((s) => !s)}
            aria-label="Ações"
            style={{
              width: 28,
              height: 28,
              borderRadius: "var(--radius-pill)",
              background: "transparent",
              border: "1px solid var(--border)",
              color: "var(--text-primary)",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <MoreVertical size={14} />
          </button>
          {open && (
            <>
              <div
                onClick={() => setOpen(false)}
                style={{ position: "fixed", inset: 0, zIndex: 60 }}
              />
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "100%",
                  marginTop: 4,
                  background: "var(--bg-overlay)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-card)",
                  minWidth: 180,
                  padding: 4,
                  zIndex: 61,
                  boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
                }}
              >
                <div style={{ padding: "6px 10px", fontSize: 11, color: "var(--text-muted)" }}>
                  Trocar role
                </div>
                {(["manager", "agent", "super_admin"] as const).map((r) => (
                  <button key={r} style={menuItem} onClick={() => handleRole(r)}>
                    {ROLE_META[r].label}
                  </button>
                ))}
                <div style={{ height: 1, background: "var(--border)", margin: "4px 0" }} />
                <button style={menuItem} onClick={handleReset}>
                  Resetar senha
                </button>
                <button style={{ ...menuItem, color: "#F87171" }} onClick={handleBlock}>
                  {u.is_blocked ? "Desbloquear" : "Bloquear acesso"}
                </button>
              </div>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

const th: React.CSSProperties = { padding: "10px 12px", textAlign: "left", fontWeight: 500 };
const td: React.CSSProperties = { padding: "12px" };
const menuItem: React.CSSProperties = {
  display: "block",
  width: "100%",
  textAlign: "left",
  padding: "8px 10px",
  fontSize: 12,
  background: "transparent",
  border: 0,
  color: "var(--text-primary)",
  cursor: "pointer",
  borderRadius: "var(--radius-sm)",
};
