import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  listWhatsAppCloudTemplates,
  createWhatsAppCloudTemplate,
  importWhatsAppLibraryTemplate,
  deleteWhatsAppCloudTemplate,
  getWhatsAppCloudHealth,
  updateWhatsAppCloudProfile,
  listWhatsAppCloudFlows,
  createAndPublishLeadFlow,
  listWhatsAppCloudGroups,
  createWhatsAppCloudGroup,
  getWhatsAppCloudCalling,
  enableWhatsAppCloudCalling,
  patchWhatsAppCloudTemplate,
  addWhatsAppCloudGroupParticipants,
  createWhatsAppCloudGroupInvite,
  listWhatsAppCloudFlowResponses,
} from "@/lib/whatsapp-cloud.functions";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { upsellCopy } from "@/lib/workspace-capabilities";
import { UpgradeCta } from "@/features/settings/upgrade-cta";
import { metaBodyVariableIssue, translateMetaTemplateError } from "@/lib/whatsapp-cloud-template";
import { formatWhatsAppQuality, formatWhatsAppSendLimit } from "@/lib/whatsapp-owner-copy";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Em análise na Meta",
  APPROVED: "Aprovado",
  REJECTED: "Recusado",
  IN_APPEAL: "Recurso",
  PAUSED: "Pausado",
  DISABLED: "Desativado",
  PENDING_DELETION: "Excluindo",
};

export function WhatsAppCloudPanel() {
  const { caps } = useWorkspacePlan();
  const qc = useQueryClient();
  const listTpl = useServerFn(listWhatsAppCloudTemplates);
  const createTpl = useServerFn(createWhatsAppCloudTemplate);
  const importLib = useServerFn(importWhatsAppLibraryTemplate);
  const delTpl = useServerFn(deleteWhatsAppCloudTemplate);
  const healthFn = useServerFn(getWhatsAppCloudHealth);
  const saveProfile = useServerFn(updateWhatsAppCloudProfile);
  const listFlows = useServerFn(listWhatsAppCloudFlows);
  const pubFlow = useServerFn(createAndPublishLeadFlow);
  const listGroups = useServerFn(listWhatsAppCloudGroups);
  const createGroup = useServerFn(createWhatsAppCloudGroup);
  const callingFn = useServerFn(getWhatsAppCloudCalling);
  const enableCall = useServerFn(enableWhatsAppCloudCalling);
  const patchTpl = useServerFn(patchWhatsAppCloudTemplate);
  const addPart = useServerFn(addWhatsAppCloudGroupParticipants);
  const inviteFn = useServerFn(createWhatsAppCloudGroupInvite);
  const flowRespFn = useServerFn(listWhatsAppCloudFlowResponses);

  const tplQ = useQuery({
    queryKey: ["wa-cloud-templates"],
    queryFn: () => listTpl(),
    enabled: caps.meta_templates,
    retry: false,
  });
  const healthQ = useQuery({
    queryKey: ["wa-cloud-health"],
    queryFn: () => healthFn(),
    retry: false,
  });
  const flowsQ = useQuery({
    queryKey: ["wa-cloud-flows"],
    queryFn: () => listFlows(),
    retry: false,
  });
  const groupsQ = useQuery({
    queryKey: ["wa-cloud-groups"],
    queryFn: () => listGroups(),
    retry: false,
  });
  const callingQ = useQuery({
    queryKey: ["wa-cloud-calling"],
    queryFn: () => callingFn(),
    retry: false,
  });

  const [name, setName] = React.useState("confirmacao_horario");
  const [body, setBody] = React.useState(
    "Olá {{1}}, seu horário está confirmado para {{2}}. Até breve!",
  );
  const [category, setCategory] = React.useState<"UTILITY" | "MARKETING" | "AUTHENTICATION">(
    "UTILITY",
  );
  const [libName, setLibName] = React.useState("");
  const [about, setAbout] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [groupSubject, setGroupSubject] = React.useState("");
  const [forwardTo, setForwardTo] = React.useState("");
  const [website, setWebsite] = React.useState("");
  const [flowName, setFlowName] = React.useState("captura_lead");
  const [editName, setEditName] = React.useState("");
  const [editBody, setEditBody] = React.useState("");
  const [groupId, setGroupId] = React.useState("");
  const [groupPhones, setGroupPhones] = React.useState("");
  const [flowRespId, setFlowRespId] = React.useState("");

  React.useEffect(() => {
    const p = (healthQ.data as any)?.profile?.businessProfile ?? (healthQ.data as any)?.profile;
    if (!p || typeof p !== "object") return;
    if (typeof p.about === "string") setAbout(p.about);
    if (typeof p.description === "string") setDescription(p.description);
    if (typeof p.email === "string") setEmail(p.email);
    const sites = p.websites ?? p.website;
    if (Array.isArray(sites) && typeof sites[0] === "string") setWebsite(sites[0]);
    else if (typeof sites === "string") setWebsite(sites);
  }, [healthQ.data]);

  const createM = useMutation({
    mutationFn: () =>
      createTpl({
        data: { name, category, language: "pt_BR", body },
      }),
    onSuccess: () => {
      toast.success("Enviado à Meta. Só dá para usar depois de Aprovado (pode levar horas).");
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) =>
      toast.error(translateMetaTemplateError(e?.message ?? "Falha ao criar")),
  });
  const importM = useMutation({
    mutationFn: () => importLib({ data: { libraryName: libName.trim(), language: "pt_BR" } }),
    onSuccess: () => {
      toast.success("Template da biblioteca importado.");
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao importar"),
  });
  const delM = useMutation({
    mutationFn: (p: { name: string; language?: string }) => delTpl({ data: p }),
    onSuccess: () => {
      toast.success("Pedido de exclusão enviado à Meta.");
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao excluir"),
  });
  const profileM = useMutation({
    mutationFn: () =>
      saveProfile({
        data: {
          about,
          description,
          email: email || undefined,
          websites: website.trim()
            ? [website.trim().startsWith("http") ? website.trim() : `https://${website.trim()}`]
            : undefined,
        },
      }),
    onSuccess: () => toast.success("Perfil atualizado na Meta."),
    onError: (e: any) => toast.error(e?.message ?? "Falha ao salvar perfil"),
  });
  const flowM = useMutation({
    mutationFn: () => pubFlow({ data: { name: flowName } }),
    onSuccess: () => {
      toast.success("Flow publicado. Envie pela conversa (botão WhatsApp extra).");
      qc.invalidateQueries({ queryKey: ["wa-cloud-flows"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha no Flow"),
  });
  const groupM = useMutation({
    mutationFn: () => createGroup({ data: { subject: groupSubject } }),
    onSuccess: () => {
      toast.success("Grupo criado (não funciona em número coexistência app+Cloud).");
      qc.invalidateQueries({ queryKey: ["wa-cloud-groups"] });
      setGroupSubject("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Falha ao criar grupo"),
  });

  const phoneDocId =
    (callingQ.data as any)?.calling?.phoneNumberDocId ??
    (callingQ.data as any)?.calling?.id ??
    (callingQ.data as any)?.calling?.phone?.id ??
    "";
  const callM = useMutation({
    mutationFn: () =>
      enableCall({
        data: { phoneNumberDocId: String(phoneDocId), forwardTo },
      }),
    onSuccess: () => toast.success("Chamada ligada (encaminha para o número informado)."),
    onError: (e: any) => toast.error(e?.message ?? "Falha ao ligar chamada"),
  });
  const patchM = useMutation({
    mutationFn: () => patchTpl({ data: { name: editName, body: editBody, language: "pt_BR" } }),
    onSuccess: () => {
      toast.success("Pedido de edição enviado à Meta.");
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) =>
      toast.error(translateMetaTemplateError(e?.message ?? "Falha ao editar")),
  });
  const partM = useMutation({
    mutationFn: () => addPart({ data: { groupId, phones: groupPhones } }),
    onSuccess: () => toast.success("Participantes enviados."),
    onError: (e: any) => toast.error(e?.message ?? "Falha (coexistência?)"),
  });
  const invM = useMutation({
    mutationFn: () => inviteFn({ data: { groupId } }),
    onSuccess: (r: any) => toast.success(typeof r?.inviteLink === "string" ? r.inviteLink : "Link gerado."),
    onError: (e: any) => toast.error(e?.message ?? "Falha no convite"),
  });
  const respQ = useQuery({
    queryKey: ["wa-cloud-flow-resp", flowRespId],
    queryFn: () => flowRespFn({ data: { flowId: flowRespId } }),
    enabled: !!flowRespId,
    retry: false,
  });

  const templates = tplQ.data?.templates ?? [];
  const phone = (healthQ.data as any)?.numberInfo?.phone ?? (healthQ.data as any)?.numberInfo;

  const field: React.CSSProperties = {
    width: "100%",
    marginTop: 4,
    padding: "8px 10px",
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "var(--bg-base)",
    color: "var(--text-primary)",
    fontSize: 13,
  };

  return (
    <div className="flex flex-col" style={{ gap: 16, marginTop: 8 }} id="cloud">
      <Card style={{ padding: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Perfil do WhatsApp</h2>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          Recado, site e e-mail que o cliente vê no WhatsApp. Lembrete e pesquisa ficam em
          Configurações → Mensagens.
        </p>
        {phone && typeof phone === "object" && !("error" in phone) ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
            <Info label="Número" value={String(phone.display_phone_number ?? "—")} />
            <Info label="Qualidade" value={formatWhatsAppQuality(phone.quality_rating)} />
            <Info label="Conversas novas por dia" value={formatWhatsAppSendLimit(phone.messaging_limit_tier)} />
            <Info label="Nome na lista" value={String(phone.verified_name ?? "—")} />
          </div>
        ) : (
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
            Qualidade e limite aparecem depois que a Meta avalia a conta.
          </p>
        )}
        <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <label style={{ fontSize: 12 }}>
            Recado no perfil do WhatsApp
            <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={139} style={field} />
          </label>
          <label style={{ fontSize: 12 }}>
            Descrição
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              style={field}
            />
          </label>
          <label style={{ fontSize: 12 }}>
            E-mail
            <input value={email} onChange={(e) => setEmail(e.target.value)} style={field} />
          </label>
          <label style={{ fontSize: 12 }}>
            Site
            <input
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="https://"
              style={field}
            />
          </label>
          <button type="button" className="btn-primary" disabled={profileM.isPending} onClick={() => profileM.mutate()}>
            Salvar perfil
          </button>
        </div>
      </Card>

      <details>
        <summary
          style={{
            fontSize: 13,
            fontWeight: 600,
            cursor: "pointer",
            color: "var(--text-secondary)",
            marginBottom: 12,
          }}
        >
          Avançado — modelos avulsos, formulários e grupos
        </summary>
        <div className="flex flex-col" style={{ gap: 16 }}>
      <Card style={{ padding: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Modelos avulsos</h2>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          {caps.meta_templates
            ? "Só para disparo manual na conversa. Lembrete e confirmação não saem daqui — use Mensagens."
            : (
              <>
                {upsellCopy("meta_templates")}{" "}
                <UpgradeCta need="meta_templates" />
              </>
            )}
        </p>
        {caps.meta_templates ? (
        <>
        <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
          <label style={{ fontSize: 12 }}>
            Nome interno (letras, números, _)
            <input value={name} onChange={(e) => setName(e.target.value)} style={field} />
          </label>
          <label style={{ fontSize: 12 }}>
            Categoria
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as any)}
              style={field}
            >
              <option value="UTILITY">Utilidade</option>
              <option value="MARKETING">Marketing</option>
              <option value="AUTHENTICATION">Autenticação</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            Corpo (use {"{{1}}"} {"{{2}}"} para variáveis)
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} style={field} />
          </label>
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: -4 }}>
            Não comece nem termine com variável. Depois de {"{{2}}"} precisa de uma palavra — ponto
            final sozinho a Meta recusa.
          </p>
          <button
            type="button"
            className="btn-primary"
            disabled={createM.isPending}
            onClick={() => {
              const issue = metaBodyVariableIssue(body);
              if (issue) {
                toast.error(issue);
                return;
              }
              createM.mutate();
            }}
          >
            {createM.isPending ? "Enviando…" : "Enviar para aprovação"}
          </button>
          <label style={{ fontSize: 12 }}>
            Ou importe da biblioteca Meta (nome exato)
            <div className="flex" style={{ gap: 8, marginTop: 4 }}>
              <input
                value={libName}
                onChange={(e) => setLibName(e.target.value)}
                placeholder="account_creation_confirmation_3"
                style={{ ...field, marginTop: 0 }}
              />
              <button
                type="button"
                disabled={importM.isPending || !libName.trim()}
                onClick={() => importM.mutate()}
                style={{
                  height: 36,
                  padding: "0 12px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "transparent",
                }}
              >
                Importar
              </button>
            </div>
          </label>
        </div>
        <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          {tplQ.isLoading ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Carregando templates…</p>
          ) : templates.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--text-muted)" }}>Nenhum modelo avulso nesta conta.</p>
          ) : (
            templates.map((t) => (
              <div
                key={`${t.name}:${t.language}`}
                className="flex items-center justify-between"
                style={{ gap: 8, padding: 8, borderRadius: 8, background: "var(--bg-overlay)" }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{t.name}</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t.language}</div>
                </div>
                <div className="flex items-center" style={{ gap: 8 }}>
                  <Badge variant={String(t.status).toUpperCase() === "APPROVED" ? "success" : "warning"}>
                    {STATUS_LABEL[String(t.status).toUpperCase()] ?? t.status ?? "—"}
                  </Badge>
                  <button
                    type="button"
                    onClick={() => delM.mutate({ name: t.name, language: t.language })}
                    style={{ fontSize: 12, background: "transparent", border: "none", cursor: "pointer" }}
                  >
                    Excluir
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        </>
        ) : null}
      </Card>

      <Card style={{ padding: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Editar um modelo avulso</h2>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          Nome interno e texto novo. A Meta analisa de novo.
        </p>
        <label style={{ fontSize: 12 }}>
          Nome + novo corpo
          <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="nome_do_modelo" style={field} />
          <textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} rows={2} style={field} />
        </label>
        <button type="button" disabled={patchM.isPending || !editName.trim() || !editBody.trim()} onClick={() => patchM.mutate()}>
          Enviar edição à Meta
        </button>
      </Card>

      <Card style={{ padding: 16 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Formulários, grupos e chamada</h2>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          Formulário no WhatsApp, grupos (não vale se o número também usa o app) e encaminhar
          ligação para um telefone.
        </p>
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <input value={flowName} onChange={(e) => setFlowName(e.target.value)} style={{ ...field, maxWidth: 220 }} />
          <button type="button" disabled={flowM.isPending} onClick={() => flowM.mutate()}>
            Criar e publicar Flow de lead
          </button>
        </div>
        <ul style={{ fontSize: 12, marginTop: 8, color: "var(--text-muted)" }}>
          {(flowsQ.data?.flows ?? []).slice(0, 8).map((f: any) => (
            <li key={f.id ?? f.name}>
              {f.name ?? f.id} — {f.status ?? "—"}
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input
            value={groupSubject}
            onChange={(e) => setGroupSubject(e.target.value)}
            placeholder="Nome do grupo"
            style={{ ...field, marginTop: 0 }}
          />
          <button type="button" disabled={groupM.isPending || !groupSubject.trim()} onClick={() => groupM.mutate()}>
            Criar grupo
          </button>
        </div>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
          {(groupsQ.data?.groups ?? []).length} grupo(s) listados.
        </p>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          <input value={groupId} onChange={(e) => setGroupId(e.target.value)} placeholder="ID do grupo" style={field} />
          <input
            value={groupPhones}
            onChange={(e) => setGroupPhones(e.target.value)}
            placeholder="+5511..., +5512..."
            style={field}
          />
          <div className="flex" style={{ gap: 8 }}>
            <button type="button" disabled={partM.isPending || !groupId.trim()} onClick={() => partM.mutate()}>
              Adicionar participantes
            </button>
            <button type="button" disabled={invM.isPending || !groupId.trim()} onClick={() => invM.mutate()}>
              Gerar convite
            </button>
          </div>
        </div>
        <label style={{ fontSize: 12, marginTop: 8 }}>
          Respostas de um Flow (id)
          <input value={flowRespId} onChange={(e) => setFlowRespId(e.target.value)} style={field} />
        </label>
        <ul style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {(respQ.data?.responses ?? []).slice(0, 5).map((r: any, i: number) => (
            <li key={r.id ?? i}>{JSON.stringify(r.response ?? r)}</li>
          ))}
        </ul>
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <input
            value={forwardTo}
            onChange={(e) => setForwardTo(e.target.value)}
            placeholder="+5511999999999"
            style={{ ...field, marginTop: 0 }}
          />
          <button type="button" disabled={callM.isPending || !forwardTo.trim() || !phoneDocId} onClick={() => callM.mutate()}>
            Ligar chamada
          </button>
        </div>
        {!phoneDocId && (
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
            Sem id do número — a Meta pode não ter habilitado voz nesta conta.
          </p>
        )}
      </Card>
        </div>
      </details>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-overlay)" }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 500 }}>{value}</div>
    </div>
  );
}
