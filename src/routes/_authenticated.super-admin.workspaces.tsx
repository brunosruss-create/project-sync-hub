import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search, Eye, PauseCircle, Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { InspectWorkspaceDrawer } from "@/features/super-admin/inspect-workspace-drawer";
import { createWorkspace } from "@/lib/super-admin-actions.functions";
import { ListPagination } from "@/components/list-pagination";
import { useListPagination } from "@/hooks/use-list-pagination";
import {
  adminCard,
  adminInput,
  adminBtn,
  adminBtnGhost,
  adminBtnDanger,
} from "./_authenticated.super-admin";

export const Route = createFileRoute("/_authenticated/super-admin/workspaces")({
  component: WorkspacesAdmin,
});

const WHATSAPP_STATUS_VARIANT: Record<"connected" | "disconnected", "success" | "neutral"> = {
  connected: "success",
  disconnected: "neutral",
};

type Workspace = {
  workspace_owner_id: string;
  owner_email: string | null;
  owner_name: string | null;
  created_at: string;
  user_count: number;
  contact_count: number;
  has_whatsapp: boolean;
  affiliate_name: string | null;
  affiliate_code: string | null;
  attribution_source: "link" | "manual" | null;
};

type AffFilter = "all" | "none" | "link" | "manual" | `code:${string}`;

function WorkspacesAdmin() {
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<"all" | "active" | "inactive">("all");
  const [affFilter, setAffFilter] = React.useState<AffFilter>("all");
  const [inspectId, setInspectId] = React.useState<string | null>(null);
  const [inspectTab, setInspectTab] = React.useState<"summary" | "settings">("summary");
  const openInspect = (id: string, tab: "summary" | "settings" = "summary") => {
    setInspectTab(tab);
    setInspectId(id);
  };
  const [formOpen, setFormOpen] = React.useState(false);

  const { data: items = [], isLoading, error } = useQuery({
    queryKey: ["admin", "workspaces"],
    queryFn: async (): Promise<Workspace[]> => {
      const { data, error } = await supabase.rpc("admin_list_workspaces");
      if (error) throw error;
      return (data ?? []) as Workspace[];
    },
  });

  const affiliatesInList = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const w of items) {
      if (w.affiliate_code) {
        map.set(w.affiliate_code, w.affiliate_name || w.affiliate_code);
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [items]);

  const filtered = items.filter((w) => {
    const isActive = w.has_whatsapp;
    if (status === "active" && !isActive) return false;
    if (status === "inactive" && isActive) return false;
    if (affFilter === "none" && w.affiliate_code) return false;
    if (affFilter === "link" && w.attribution_source !== "link") return false;
    if (affFilter === "manual" && w.attribution_source !== "manual") return false;
    if (affFilter.startsWith("code:") && w.affiliate_code !== affFilter.slice(5)) return false;
    if (search) {
      const hay = `${w.owner_name ?? ""} ${w.owner_email ?? ""} ${w.affiliate_name ?? ""} ${w.affiliate_code ?? ""}`.toLowerCase();
      if (!hay.includes(search.toLowerCase())) return false;
    }
    return true;
  });

  const { page, totalPages, pageItems, setPage, total, showPager } = useListPagination(
    filtered,
    `${search}|${status}|${affFilter}`,
  );

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 600 }}>Workspaces</h2>
          <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
            {isLoading ? "Carregando…" : `${filtered.length} de ${items.length} workspaces`}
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
              Novo workspace
            </>
          )}
        </button>
      </div>

      {formOpen && <CreateWorkspaceForm onDone={() => setFormOpen(false)} />}

      <div className="flex gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-1" style={{ minWidth: 240, ...adminInput, padding: "0 10px" }}>
          <Search size={14} style={{ color: "var(--text-muted)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou email…"
            style={{
              flex: 1,
              border: 0,
              background: "transparent",
              color: "var(--text-primary)",
              fontSize: 13,
              outline: 0,
            }}
          />
        </div>
        <select style={adminInput} value={status} onChange={(e) => setStatus(e.target.value as never)}>
          <option value="all">Todos os status</option>
          <option value="active">Com WhatsApp conectado</option>
          <option value="inactive">Sem WhatsApp</option>
        </select>
        <select
          style={adminInput}
          value={affFilter}
          onChange={(e) => setAffFilter(e.target.value as AffFilter)}
        >
          <option value="all">Todos os afiliados</option>
          <option value="none">Sem afiliado</option>
          <option value="link">Veio do link</option>
          <option value="manual">X1</option>
          {affiliatesInList.map(([code, name]) => (
            <option key={code} value={`code:${code}`}>
              Afiliado: {name}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div style={{ ...adminCard, color: "#F87171" }}>
          Erro ao carregar workspaces: {(error as Error).message}
        </div>
      ) : (
        <div style={{ ...adminCard, padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "var(--bg-overlay)", color: "var(--text-muted)", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                <Th>Dono</Th>
                <Th>Email</Th>
                <Th>Afiliado</Th>
                <Th>Usuários</Th>
                <Th>Contatos</Th>
                <Th>WhatsApp</Th>
                <Th>Criado em</Th>
                <Th>Ações</Th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && !isLoading ? (
                <tr>
                  <td colSpan={8} style={{ padding: 24, textAlign: "center", color: "var(--text-muted)" }}>
                    Nenhum workspace encontrado.
                  </td>
                </tr>
              ) : (
                pageItems.map((w) => (
                  <tr key={w.workspace_owner_id} style={{ borderTop: "1px solid var(--border)" }}>
                    <Td style={{ fontWeight: 500 }}>{w.owner_name ?? "—"}</Td>
                    <Td style={{ color: "var(--text-muted)" }}>{w.owner_email ?? "—"}</Td>
                    <Td>
                      {w.affiliate_name || w.affiliate_code ? (
                        <span>
                          {w.affiliate_name || w.affiliate_code}
                          {w.attribution_source === "manual" ? (
                            <span style={{ color: "var(--text-muted)" }}> · X1</span>
                          ) : w.attribution_source === "link" ? (
                            <span style={{ color: "var(--text-muted)" }}> · link</span>
                          ) : null}
                        </span>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td>{w.user_count}</Td>
                    <Td>{Number(w.contact_count).toLocaleString("pt-BR")}</Td>
                    <Td>
                      {w.has_whatsapp ? (
                        <Badge variant={WHATSAPP_STATUS_VARIANT.connected}>
                          Conectado
                        </Badge>
                      ) : (
                        "—"
                      )}
                    </Td>
                    <Td style={{ color: "var(--text-muted)" }}>
                      {new Date(w.created_at).toLocaleDateString("pt-BR")}
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <button
                          style={adminBtnGhost}
                          title="Ver workspace"
                          aria-label="Ver workspace"
                          onClick={() => openInspect(w.workspace_owner_id)}
                        >
                          <Eye size={12} />
                        </button>
                        <button
                          style={adminBtnGhost}
                          title="Suspender workspace"
                          aria-label="Suspender workspace"
                          onClick={() => openInspect(w.workspace_owner_id, "settings")}
                        >
                          <PauseCircle size={12} />
                        </button>
                        <button
                          style={adminBtnDanger}
                          title="Deletar workspace"
                          aria-label="Deletar workspace"
                          onClick={() => openInspect(w.workspace_owner_id, "settings")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))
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
      <InspectWorkspaceDrawer
        ownerId={inspectId}
        initialTab={inspectTab}
        onClose={() => {
          setInspectId(null);
          setInspectTab("summary");
        }}
      />
    </div>
  );
}

function CreateWorkspaceForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const createFn = useServerFn(createWorkspace);
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");

  const createMut = useMutation({
    mutationFn: () =>
      createFn({
        data: { email, password, full_name: fullName },
      }),
    onSuccess: () => {
      toast.success("Workspace criado. O dono já pode entrar com e-mail e senha.");
      setFullName("");
      setEmail("");
      setPassword("");
      qc.invalidateQueries({ queryKey: ["admin", "workspaces"] });
      qc.invalidateQueries({ queryKey: ["admin", "users"] });
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        createMut.mutate();
      }}
      style={{ ...adminCard, display: "flex", flexDirection: "column", gap: 10 }}
    >
      <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0 }}>
        Empresa nova: o dono recebe a própria conta. Não entra em workspace que já existe.
      </p>
      <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
        Nome do dono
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
      <button
        type="submit"
        disabled={createMut.isPending}
        style={{ ...adminBtn, alignSelf: "flex-start", opacity: createMut.isPending ? 0.6 : 1 }}
      >
        {createMut.isPending ? "Criando…" : "Criar workspace"}
      </button>
    </form>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th style={{ padding: "10px 12px", textAlign: "left", fontWeight: 500 }}>{children}</th>;
}
function Td({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return <td style={{ padding: "12px", ...style }}>{children}</td>;
}
