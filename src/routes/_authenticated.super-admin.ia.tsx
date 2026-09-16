import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, AlertTriangle } from "lucide-react";
import {
  getAiGlobalSettings,
  updateAiGlobalSettings,
  testGeminiConnection,
  listAiSegments,
  toggleAiSegment,
  upsertAiSegment,
  getAiUsageMetrics,
} from "@/lib/ai-admin.functions";
import { adminCard, adminInput, adminBtn, adminBtnGhost } from "./_authenticated.super-admin";
import { FIELD_LABELS } from "@/lib/field-labels";
import { GENERAL_INFO_LABELS } from "@/lib/general-info-labels";
import { ToggleRow } from "@/components/toggle-row";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { EmptyState as SharedEmptyState } from "@/components/empty-state";
import {
  CHATZEN_SEGMENT_PROMPT,
  CHATZEN_SEGMENT_SLUG,
  CHATZEN_SUGGESTED_SERVICES,
} from "@/lib/chatzen-atendimento";

export const Route = createFileRoute("/_authenticated/super-admin/ia")({
  component: SuperAdminAIPage,
});

type Tab = "gemini" | "segments" | "usage";

const CONNECTION_STATUS_VARIANT: Record<"ok" | "error" | "untested", BadgeVariant> = {
  ok: "success",
  error: "danger",
  untested: "neutral",
};

const SEGMENT_STATUS_VARIANT: Record<"active" | "inactive", BadgeVariant> = {
  active: "success",
  inactive: "neutral",
};

function SuperAdminAIPage() {
  const [tab, setTab] = React.useState<Tab>("gemini");
  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div>
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>Inteligência Artificial</h2>
        <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 4 }}>
          Configure o Gemini, segmentos e acompanhe o consumo.
        </p>
      </div>
      <div className="flex gap-1" style={{ borderBottom: "1px solid var(--border)" }}>
        {([
          ["gemini", "Configuração Gemini"],
          ["segments", "Segmentos"],
          ["usage", "Consumo"],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            style={{
              ...adminBtnGhost,
              border: 0,
              borderBottom: tab === k ? "2px solid var(--brand-400)" : "2px solid transparent",
              borderRadius: 0,
              color: tab === k ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "gemini" && <GeminiTab />}
      {tab === "segments" && <SegmentsTab />}
      {tab === "usage" && <UsageTab />}
    </div>
  );
}

function GeminiTab() {
  const fetchFn = useServerFn(getAiGlobalSettings);
  const updateFn = useServerFn(updateAiGlobalSettings);
  const testFn = useServerFn(testGeminiConnection);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["ai-globals"], queryFn: () => fetchFn() });
  const savedKeyMasked = q.data?.settings?.gemini_api_key?.value ?? "";
  const savedKeyLength = q.data?.settings?.gemini_api_key?.length ?? 0;
  const [form, setForm] = React.useState<Record<string, string>>({});
  React.useEffect(() => {
    if (q.data?.settings) {
      setForm({
        gemini_api_key: "",
        gemini_model: q.data.settings.gemini_model?.value ?? "gemini-3.1-flash-lite",
        gemini_temperature: q.data.settings.gemini_temperature?.value ?? "0.7",
        gemini_max_tokens: q.data.settings.gemini_max_tokens?.value ?? "1000",
        ai_base_prompt: q.data.settings.ai_base_prompt?.value ?? "",
      });
    }
  }, [q.data]);
  const [testing, setTesting] = React.useState(false);
  const [status, setStatus] = React.useState<{ ok: boolean; msg: string } | null>(null);

  const save = async () => {
    try {
      const payload: Record<string, string> = { ...form };
      // Não sobrescreve a chave com vazio (deixar em branco = manter a atual)
      if (!payload.gemini_api_key) delete payload.gemini_api_key;
      const r = await updateFn({ data: payload });
      const verifiedStr = r.verified
        ? Object.entries(r.verified)
            .map(([k, n]) => `${k}=${n}ch`)
            .join(", ")
        : "";
      toast.success(
        `Configurações salvas (${r.saved} campos). Banco confirmou: ${verifiedStr || "—"}`,
      );
      await qc.invalidateQueries({ queryKey: ["ai-globals"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar", { duration: 10000 });
    }
  };
  const test = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const r = await testFn();
      setStatus({ ok: r.ok, msg: r.ok ? `Conectado (${r.model})` : r.error ?? "Erro" });
    } finally {
      setTesting(false);
    }
  };

  if (q.isLoading) return <p style={{ fontSize: 13, opacity: 0.6 }}>Carregando…</p>;

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div style={adminCard}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Status da conexão</div>
            <div style={{ marginTop: 6 }}>
              <Badge
                variant={CONNECTION_STATUS_VARIANT[status ? (status.ok ? "ok" : "error") : "untested"]}
                withDot={!!status}
              >
                {status ? status.msg : "Não testado"}
              </Badge>
            </div>
          </div>
          <button style={adminBtn} onClick={test} disabled={testing}>
            {testing ? "Testando…" : "Testar agora"}
          </button>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>Credenciais</div>
        <Field label="API Key do Google Gemini">
          <input
            type="password"
            style={adminInput}
            value={form.gemini_api_key ?? ""}
            onChange={(e) => setForm({ ...form, gemini_api_key: e.target.value })}
            placeholder={savedKeyLength ? "Deixe vazio para manter a chave atual" : "AIzaSy…"}
            autoComplete="off"
          />
          <div style={{ marginTop: 6 }}>
            {savedKeyLength ? (
              <Badge variant="success">
                <CheckCircle2 size={11} aria-hidden />
                Chave salva no banco ({savedKeyMasked}, {savedKeyLength} caracteres)
              </Badge>
            ) : (
              <Badge variant="warning">
                <AlertTriangle size={11} aria-hidden />
                Nenhuma chave salva no banco ainda
              </Badge>
            )}
          </div>
        </Field>
        <Field label="Modelo">
          <select
            style={adminInput}
            value={form.gemini_model ?? ""}
            onChange={(e) => setForm({ ...form, gemini_model: e.target.value })}
          >
            <optgroup label="Gemini 3 (mais novos)">
              <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash-Lite (recomendado — estável, rápido e barato)</option>
              <option value="gemini-3-flash-preview">Gemini 3 Flash (preview — frontier-class)</option>
              <option value="gemini-3.1-pro-preview">Gemini 3.1 Pro (preview — qualidade máxima)</option>
              <option value="gemini-3.1-flash-lite-preview">Gemini 3.1 Flash-Lite (preview)</option>
            </optgroup>
            <optgroup label="Gemini 2.5 (estáveis)">
              <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
              <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash-Lite</option>
              <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
            </optgroup>
          </select>
        </Field>
        <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <Field label={`Temperatura (${form.gemini_temperature})`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={parseFloat(form.gemini_temperature ?? "0.7")}
              onChange={(e) => setForm({ ...form, gemini_temperature: e.target.value })}
            />
          </Field>
          <Field label="Máximo de tokens">
            <input
              type="number"
              min={200}
              max={2000}
              style={adminInput}
              value={form.gemini_max_tokens ?? ""}
              onChange={(e) => setForm({ ...form, gemini_max_tokens: e.target.value })}
            />
          </Field>
        </div>
      </div>

      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Prompt base universal</div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>
          Aplicado a TODOS os workspaces como camada 1. Não trave o idioma da
          resposta (ex.: “sempre em português”) — quem manda é o idioma do chat
          do workspace.
        </p>
        <textarea
          ref={(el) => {
            if (el) {
              el.style.height = "auto";
              el.style.height = el.scrollHeight + "px";
            }
          }}
          style={{
            ...adminInput,
            width: "100%",
            display: "block",
            minHeight: 200,
            padding: 10,
            fontFamily: "monospace",
            fontSize: 12,
            resize: "vertical",
            overflow: "hidden",
            boxSizing: "border-box",
          }}
          value={form.ai_base_prompt ?? ""}
          onChange={(e) => {
            setForm({ ...form, ai_base_prompt: e.target.value });
            e.currentTarget.style.height = "auto";
            e.currentTarget.style.height = e.currentTarget.scrollHeight + "px";
          }}
        />
      </div>

      <div className="flex justify-end">
        <button style={adminBtn} onClick={save}>Salvar configurações</button>
      </div>
    </div>
  );
}

function SegmentsTab() {
  const listFn = useServerFn(listAiSegments);
  const toggleFn = useServerFn(toggleAiSegment);
  const upsertFn = useServerFn(upsertAiSegment);
  const q = useQuery({ queryKey: ["ai-segments"], queryFn: () => listFn() });
  const [editing, setEditing] = React.useState<any>(null);

  if (q.isLoading) return <p style={{ fontSize: 13, opacity: 0.6 }}>Carregando…</p>;

  const openNew = (preset: "blank" | "chatzen") => {
    if (preset === "chatzen") {
      setEditing({
        name: "ChatZen (interno)",
        slug: CHATZEN_SEGMENT_SLUG,
        description: "Atendimento oficial ChatZen — não escolher no onboarding.",
        icon: "💬",
        is_active: false,
        segment_prompt: CHATZEN_SEGMENT_PROMPT,
        default_assistant_name: "Sofia",
        default_tone: "Amigável",
        default_transfer_keywords: ["humano", "atendente", "bruno", "reclamação"],
        default_required_fields: [],
        default_general_info_fields: [],
        suggested_services: [...CHATZEN_SUGGESTED_SERVICES],
      });
      return;
    }
    setEditing({
      name: "",
      slug: "",
      description: "",
      icon: "🏢",
      is_active: false,
      segment_prompt: "",
      default_assistant_name: "Sofia",
      default_tone: "Amigável",
      default_transfer_keywords: [],
      default_required_fields: [],
      default_general_info_fields: [],
      suggested_services: [],
    });
  };

  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <div className="flex flex-wrap" style={{ gap: 8 }}>
        <button type="button" style={adminBtnGhost} onClick={() => openNew("blank")}>
          Novo segmento
        </button>
        <button type="button" style={adminBtn} onClick={() => openNew("chatzen")}>
          Criar ChatZen (interno)
        </button>
      </div>
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(280px, 100%), 1fr))" }}
      >
        {(q.data?.segments ?? []).map((s: any) => (
          <div key={s.id} style={adminCard}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{s.name}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {s.description}
                </div>
              </div>
              <div className="flex flex-col items-end" style={{ gap: 6 }}>
                <Badge variant={SEGMENT_STATUS_VARIANT[s.is_active ? "active" : "inactive"]}>
                  {s.is_active ? "Ativo" : "Inativo"}
                </Badge>
                <input
                  type="checkbox"
                  checked={s.is_active}
                  onChange={async (e) => {
                    await toggleFn({ data: { id: s.id, active: e.target.checked } });
                    q.refetch();
                  }}
                />
              </div>
            </div>
            <div style={{ marginTop: 10, fontSize: 11, color: "var(--text-muted)" }}>
              {s.workspace_count} workspace(s) usando
            </div>
            <div style={{ marginTop: 10 }}>
              <button style={adminBtnGhost} onClick={() => setEditing(s)}>
                Editar prompt
              </button>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <SegmentEditor
          segment={editing}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            try {
              const data = { ...payload };
              if (!data.id) delete data.id;
              await upsertFn({ data });
              toast.success("Segmento salvo");
              setEditing(null);
              q.refetch();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro");
            }
          }}
        />
      )}
    </div>
  );
}

function FieldCatalogEditor({
  activeKeys,
  labels,
  onToggle,
  emptyText,
}: {
  activeKeys: string[];
  labels: Record<string, string>;
  onToggle: (key: string, on: boolean) => void;
  emptyText: string;
}) {
  const [showCatalog, setShowCatalog] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const restKeys = Object.keys(labels)
    .filter((k) => !activeKeys.includes(k))
    .filter((k) => labels[k].toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      {activeKeys.length > 0 ? (
        <div>
          {activeKeys.map((key) => (
            <ToggleRow
              key={key}
              label={labels[key] ?? key}
              value={true}
              onChange={(v) => onToggle(key, v)}
            />
          ))}
        </div>
      ) : (
        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{emptyText}</p>
      )}
      <button
        type="button"
        onClick={() => setShowCatalog((v) => !v)}
        style={{ ...adminBtnGhost, height: 30, padding: "0 10px", fontSize: 12, marginTop: 8 }}
      >
        {showCatalog ? "Ocultar catálogo" : "+ Adicionar campo do catálogo"}
      </button>
      {showCatalog && (
        <div style={{ marginTop: 10 }}>
          <input
            style={{ ...adminInput, marginBottom: 6 }}
            placeholder="Buscar campo do catálogo…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div style={{ maxHeight: 200, overflow: "auto" }}>
            {restKeys.map((key) => (
              <ToggleRow
                key={key}
                label={labels[key]}
                value={false}
                onChange={(v) => onToggle(key, v)}
              />
            ))}
            {restKeys.length === 0 && (
              <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Nenhum campo encontrado.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function SegmentEditor({
  segment,
  onClose,
  onSave,
}: {
  segment: any;
  onClose: () => void;
  onSave: (p: any) => void;
}) {
  const isNew = !segment.id;
  const [s, setS] = React.useState({
    id: segment.id,
    name: segment.name,
    slug: segment.slug ?? "",
    description: segment.description ?? "",
    icon: segment.icon ?? "🏢",
    is_active: segment.is_active ?? false,
    segment_prompt: segment.segment_prompt ?? "",
    default_assistant_name: segment.default_assistant_name ?? "Sofia",
    default_tone: segment.default_tone ?? "Amigável",
    default_transfer_keywords: segment.default_transfer_keywords ?? [],
    default_required_fields: segment.default_required_fields ?? [],
    default_general_info_fields: segment.default_general_info_fields ?? [],
    suggested_services: segment.suggested_services ?? [],
  });
  const toggleField = (key: string, on: boolean) =>
    setS((prev) => ({
      ...prev,
      default_required_fields: on
        ? [...prev.default_required_fields, key]
        : prev.default_required_fields.filter((f: string) => f !== key),
    }));
  const toggleGeneralInfo = (key: string, on: boolean) =>
    setS((prev) => ({
      ...prev,
      default_general_info_fields: on
        ? [...prev.default_general_info_fields, key]
        : prev.default_general_info_fields.filter((f: string) => f !== key),
    }));
  return (
    <Modal
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={isNew ? "Novo segmento" : `Editar: ${segment.name}`}
      size="lg"
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => onSave(s)}>
            Salvar
          </Button>
        </>
      }
    >
        <div className="grid gap-3">
          <Field label="Nome">
            <input
              style={adminInput}
              value={s.name}
              onChange={(e) => setS({ ...s, name: e.target.value })}
            />
          </Field>
        </div>
        <Field label="Slug (a-z, 0-9, _)">
          <input
            style={adminInput}
            value={s.slug}
            onChange={(e) =>
              setS({ ...s, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })
            }
          />
        </Field>
        <label className="flex items-center" style={{ gap: 8, marginBottom: 12, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={s.is_active}
            onChange={(e) => setS({ ...s, is_active: e.target.checked })}
          />
          Ativo no onboarding dos clientes
        </label>
        <Field label="Descrição">
          <input
            style={adminInput}
            value={s.description}
            onChange={(e) => setS({ ...s, description: e.target.value })}
          />
        </Field>
        <Field label="Nome padrão do assistente">
          <input
            style={adminInput}
            value={s.default_assistant_name}
            onChange={(e) => setS({ ...s, default_assistant_name: e.target.value })}
          />
        </Field>
        <Field label="Prompt do segmento (camada 2)">
          <textarea
            style={{ ...adminInput, height: 240, padding: 10, fontFamily: "monospace", fontSize: 12 }}
            value={s.segment_prompt}
            onChange={(e) => setS({ ...s, segment_prompt: e.target.value })}
          />
        </Field>
        <Field label="Palavras de transferência (separadas por vírgula)">
          <input
            style={adminInput}
            value={s.default_transfer_keywords.join(", ")}
            onChange={(e) =>
              setS({
                ...s,
                default_transfer_keywords: e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field label="Campos obrigatórios antes de agendar (a IA sempre pergunta se ainda não souber)">
          <FieldCatalogEditor
            activeKeys={s.default_required_fields}
            labels={FIELD_LABELS}
            onToggle={toggleField}
            emptyText="Nenhum campo ativo neste segmento ainda."
          />
        </Field>
        <Field label="Informações gerais sugeridas (a IA responde isso se o cliente perguntar)">
          <FieldCatalogEditor
            activeKeys={s.default_general_info_fields}
            labels={GENERAL_INFO_LABELS}
            onToggle={toggleGeneralInfo}
            emptyText="Nenhuma informação sugerida neste segmento ainda."
          />
        </Field>
    </Modal>
  );
}

function UsageTab() {
  const fn = useServerFn(getAiUsageMetrics);
  const q = useQuery({ queryKey: ["ai-usage"], queryFn: () => fn() });
  if (q.isLoading) return <p style={{ fontSize: 13, opacity: 0.6 }}>Carregando…</p>;
  const m = q.data;
  if (!m) return null;
  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))" }}>
        <Stat label="Mensagens IA hoje" value={m.messages_today} />
        <Stat label="Tokens (mês)" value={(m.tokens_month ?? 0).toLocaleString()} />
        <Stat label="Custo estimado (USD)" value={`$${m.cost_month_usd}`} />
        <Stat label="Workspaces com IA ativa" value={m.ai_active_workspaces} />
      </div>
      <div style={adminCard}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Top 10 workspaces (mês)</div>
        <table style={{ width: "100%", fontSize: 12 }}>
          <thead>
            <tr style={{ color: "var(--text-muted)", textAlign: "left" }}>
              <th style={{ padding: 6 }}>Email</th>
              <th style={{ padding: 6 }}>Tokens</th>
            </tr>
          </thead>
          <tbody>
            {(m.top_workspaces ?? []).map((w) => (
              <tr key={w.workspace_owner_id} style={{ borderTop: "1px solid var(--border)" }}>
                <td style={{ padding: 6 }}>{w.email ?? w.workspace_owner_id.slice(0, 8)}</td>
                <td style={{ padding: 6 }}>{(w.tokens_total ?? 0).toLocaleString()}</td>
              </tr>
            ))}
            {(m.top_workspaces ?? []).length === 0 && (
              <tr>
                <td colSpan={2} style={{ padding: 0 }}>
                  <SharedEmptyState title="Sem dados ainda" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div style={adminCard}>
      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 6 }}>{value}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col" style={{ gap: 4, marginBottom: 12 }}>
      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</span>
      {children}
    </label>
  );
}
