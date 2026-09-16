import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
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
  patchWhatsAppCloudTemplate,
} from "@/lib/whatsapp-cloud.functions";
import {
  getNativeMetaTemplateStatus,
  submitNativeMetaTemplates,
  type NativeMetaTemplateUi,
} from "@/lib/meta-native-templates.functions";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import { upsellCopy } from "@/lib/workspace-capabilities";
import { UpgradeCta } from "@/features/settings/upgrade-cta";
import { metaBodyVariableIssue, translateMetaTemplateError } from "@/lib/whatsapp-cloud-template";
import { formatWhatsAppQuality, formatWhatsAppSendLimit } from "@/lib/whatsapp-owner-copy";
import { isNativeTemplateName, nativeMetaRequiredNeedsSubmit } from "@/lib/meta-automation-template";
import { MESSAGE_DEFAULTS } from "@/lib/message-defaults";
import { NativeMetaStatus } from "@/features/whatsapp/native-meta-status";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

const META_STATUS_KEY: Record<string, MessageKey> = {
  PENDING: "connections.metaPending",
  APPROVED: "connections.metaApproved",
  REJECTED: "connections.metaRejected",
  IN_APPEAL: "connections.metaAppeal",
  PAUSED: "connections.metaPaused",
  DISABLED: "connections.metaDisabled",
  PENDING_DELETION: "connections.metaDeleting",
};

type Tab = "perfil" | "modelos" | "avancado";

export function WhatsAppCloudPanel() {
  const { t } = useLocale();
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
  const patchTpl = useServerFn(patchWhatsAppCloudTemplate);
  const metaStatusFn = useServerFn(getNativeMetaTemplateStatus);
  const submitMetaFn = useServerFn(submitNativeMetaTemplates);

  const [tab, setTab] = React.useState<Tab>("perfil");
  const [guideDismissed, setGuideDismissed] = React.useState(false);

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
  const metaQ = useQuery({
    queryKey: ["native-meta-templates"],
    queryFn: () => metaStatusFn(),
    retry: false,
  });

  const [name, setName] = React.useState("");
  const [body, setBody] = React.useState("");
  const [showCreateAvulso, setShowCreateAvulso] = React.useState(false);
  const [category, setCategory] = React.useState<"UTILITY" | "MARKETING" | "AUTHENTICATION">(
    "UTILITY",
  );
  const [libName, setLibName] = React.useState("");
  const [about, setAbout] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [website, setWebsite] = React.useState("");
  const [flowName, setFlowName] = React.useState("captura_lead");
  const [editName, setEditName] = React.useState("");
  const [editBody, setEditBody] = React.useState("");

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
      toast.success(t("connections.sentToMeta"));
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) =>
      toast.error(translateMetaTemplateError(e?.message ?? t("connections.createFail"))),
  });
  const importM = useMutation({
    mutationFn: () => importLib({ data: { libraryName: libName.trim(), language: "pt_BR" } }),
    onSuccess: () => {
      toast.success(t("connections.imported"));
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("connections.importFail")),
  });
  const delM = useMutation({
    mutationFn: (p: { name: string; language?: string }) => delTpl({ data: p }),
    onSuccess: () => {
      toast.success(t("connections.deleteRequested"));
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("quickReplies.deleteFail")),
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
    onSuccess: () => toast.success(t("connections.profileUpdatedMeta")),
    onError: (e: any) => toast.error(e?.message ?? t("connections.profileSaveFail")),
  });
  const flowM = useMutation({
    mutationFn: () => pubFlow({ data: { name: flowName } }),
    onSuccess: () => {
      toast.success(t("connections.flowPublished"));
      qc.invalidateQueries({ queryKey: ["wa-cloud-flows"] });
    },
    onError: (e: any) => toast.error(e?.message ?? t("connections.flowFail")),
  });
  const patchM = useMutation({
    mutationFn: () => patchTpl({ data: { name: editName, body: editBody, language: "pt_BR" } }),
    onSuccess: () => {
      toast.success(t("connections.editRequested"));
      qc.invalidateQueries({ queryKey: ["wa-cloud-templates"] });
    },
    onError: (e: any) =>
      toast.error(translateMetaTemplateError(e?.message ?? t("connections.editFail"))),
  });
  const submitMeta = useMutation({
    mutationFn: (keys?: NativeMetaTemplateUi["key"][]) =>
      submitMetaFn({ data: keys ? { keys } : {} }),
    onSuccess: (r: any) => {
      const failed = (r?.results ?? []).filter((x: any) => !x.ok);
      qc.invalidateQueries({ queryKey: ["native-meta-templates"] });
      if (failed.length) toast.error(failed[0]?.error ?? t("connections.metaRefused"));
      else toast.success(t("connections.reviewSent"));
    },
    onError: (e: any) => toast.error(e?.message ?? t("connections.sendFail")),
  });

  const templates = tplQ.data?.templates ?? [];
  const avulsos = templates.filter((t: any) => !isNativeTemplateName(t.name));
  const metaTemplates = metaQ.data?.templates ?? [];
  const needsMetaSubmit = nativeMetaRequiredNeedsSubmit(metaTemplates);
  const phone = (healthQ.data as any)?.numberInfo?.phone ?? (healthQ.data as any)?.numberInfo;

  const profileFilled = Boolean(about.trim() || website.trim());
  const showGuide = !guideDismissed && (!profileFilled || needsMetaSubmit);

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
      {showGuide && (
        <Card style={{ padding: 16 }}>
          <div className="flex items-start justify-between" style={{ gap: 8 }}>
            <div>
              <h2 style={{ fontSize: 15, fontWeight: 600 }}>{t("connections.firstSteps")}</h2>
              <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                {t("connections.firstStepsBody")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setGuideDismissed(true)}
              style={{ fontSize: 12, background: "transparent", border: "none", cursor: "pointer", color: "var(--text-muted)" }}
            >
              {t("connections.dismiss")}
            </button>
          </div>
          <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
            <GuideRow
              done={profileFilled}
              label={t("connections.recadoSite")}
              action={profileFilled ? undefined : t("connections.complete")}
              onAction={() => setTab("perfil")}
            />
            <GuideRow
              done={!needsMetaSubmit}
              label={t("connections.reminderReviewed")}
              action={needsMetaSubmit ? t("connections.seeTemplates") : undefined}
              onAction={() => setTab("modelos")}
            />
            <GuideRow
              done
              label={t("connections.extraResources")}
              hint={t("connections.extraResourcesHint")}
            />
          </div>
        </Card>
      )}

      <div className="flex" style={{ gap: 4, background: "var(--bg-overlay)", padding: 4, borderRadius: "var(--radius-pill)", width: "fit-content" }}>
        <TabButton active={tab === "perfil"} onClick={() => setTab("perfil")}>{t("connections.tabProfile")}</TabButton>
        <TabButton active={tab === "modelos"} onClick={() => setTab("modelos")}>{t("connections.tabTemplates")}</TabButton>
        <TabButton active={tab === "avancado"} onClick={() => setTab("avancado")}>{t("connections.tabAdvanced")}</TabButton>
      </div>

      {tab === "perfil" && (
        <Card style={{ padding: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("connections.waProfileTitle")}</h2>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
            {t("connections.waProfileBody")}
          </p>
          {phone && typeof phone === "object" && !("error" in phone) ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10 }}>
              <Info label={t("connections.number")} value={String(phone.display_phone_number ?? "—")} />
              <Info label={t("connections.quality")} value={formatWhatsAppQuality(phone.quality_rating)} />
              <Info label={t("connections.newChatsPerDay")} value={formatWhatsAppSendLimit(phone.messaging_limit_tier)} />
              <Info label={t("connections.listName")} value={String(phone.verified_name ?? "—")} />
            </div>
          ) : (
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 8 }}>
              {t("connections.qualityLater")}
            </p>
          )}
          <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
            <label style={{ fontSize: 12 }}>
              {t("connections.profileAbout")}
              <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={139} style={field} />
            </label>
            <label style={{ fontSize: 12 }}>
              {t("services.description")}
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                style={field}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              {t("common.email")}
              <input value={email} onChange={(e) => setEmail(e.target.value)} style={field} />
            </label>
            <label style={{ fontSize: 12 }}>
              {t("workspace.website")}
              <input
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://"
                style={field}
              />
            </label>
            <button type="button" className="btn-primary" disabled={profileM.isPending} onClick={() => profileM.mutate()}>
              {t("connections.saveProfile")}
            </button>
          </div>
        </Card>
      )}

      {tab === "modelos" && (
        <div className="flex flex-col" style={{ gap: 16 }}>
          <Card style={{ padding: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("connections.autoNotices")}</h2>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("connections.autoNoticesBody")}
            </p>
            {!metaQ.data?.connected ? (
              <p style={{ fontSize: 13, color: "var(--text-muted)", marginTop: 12 }}>
                {t("connections.connectOfficialReview")}
              </p>
            ) : (
              <>
                {needsMetaSubmit && (
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ marginTop: 12 }}
                    disabled={submitMeta.isPending}
                    onClick={() => submitMeta.mutate(undefined)}
                  >
                    {submitMeta.isPending ? t("common.sending") : t("connections.askReminderReview")}
                  </button>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
                  {metaTemplates.map((tpl) => (
                    <div
                      key={tpl.key}
                      style={{ padding: 10, borderRadius: 8, background: "var(--bg-overlay)" }}
                    >
                      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                        {MESSAGE_DEFAULTS[tpl.key].label}
                        {tpl.key === "booking_reminder" ? t("connections.needMeta") : ""}
                      </div>
                      <NativeMetaStatus
                        cloud={tpl}
                        busy={submitMeta.isPending}
                        onSubmit={() => submitMeta.mutate([tpl.key])}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          <Card style={{ padding: 16 }}>
            <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("connections.extraTemplates")}</h2>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {caps.meta_templates ? (
                t("connections.extraTemplatesBody")
              ) : (
                <>
                  {upsellCopy("meta_templates")} <UpgradeCta need="meta_templates" />
                </>
              )}
            </p>
            {caps.meta_templates ? (
              <>
                {!showCreateAvulso ? (
                  <button
                    type="button"
                    onClick={() => setShowCreateAvulso(true)}
                    style={{
                      marginTop: 12,
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 8,
                      border: "1px solid var(--border)",
                      background: "transparent",
                      fontSize: 13,
                      cursor: "pointer",
                    }}
                  >
                    {t("connections.createExtra")}
                  </button>
                ) : (
                <div style={{ display: "grid", gap: 10, marginTop: 12 }}>
                  <label style={{ fontSize: 12 }}>
                    {t("connections.internalName")}
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="promo_retorno"
                      style={field}
                    />
                  </label>
                  <label style={{ fontSize: 12 }}>
                    {t("connections.category")}
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as any)}
                      style={field}
                    >
                      <option value="UTILITY">{t("connections.utility")}</option>
                      <option value="MARKETING">{t("connections.marketing")}</option>
                      <option value="AUTHENTICATION">{t("connections.authentication")}</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12 }}>
                    {t("connections.extraBodyLabel")}
                    <textarea
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      rows={3}
                      placeholder={t("connections.extraBodyPh")}
                      style={field}
                    />
                  </label>
                  <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: -4 }}>
                    {t("connections.extraBodyHint")}
                  </p>
                  <button
                    type="button"
                    disabled={createM.isPending || !name.trim() || !body.trim()}
                    onClick={() => {
                      const issue = metaBodyVariableIssue(body);
                      if (issue) {
                        toast.error(issue);
                        return;
                      }
                      createM.mutate();
                    }}
                    style={{
                      height: 36,
                      padding: "0 12px",
                      borderRadius: 8,
                      border: "1px solid var(--border-strong)",
                      background: "var(--bg-surface)",
                      fontSize: 13,
                      cursor: createM.isPending || !name.trim() || !body.trim() ? "not-allowed" : "pointer",
                    }}
                  >
                    {createM.isPending ? t("common.sending") : t("connections.sendStandalone")}
                  </button>
                  <label style={{ fontSize: 12 }}>
                    {t("connections.importFromLib")}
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
                        {t("connections.importBtn")}
                      </button>
                    </div>
                  </label>
                </div>
                )}
                <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
                  {tplQ.isLoading ? (
                    <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("connections.loadingTemplates")}</p>
                  ) : avulsos.length === 0 ? (
                    <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("connections.noExtraTemplates")}</p>
                  ) : (
                    avulsos.map((row: any) => (
                      <div
                        key={`${row.name}:${row.language}`}
                        className="flex items-center justify-between"
                        style={{ gap: 8, padding: 8, borderRadius: 8, background: "var(--bg-overlay)" }}
                      >
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{row.name}</div>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{row.language}</div>
                        </div>
                        <div className="flex items-center" style={{ gap: 8 }}>
                          <Badge variant={String(row.status).toUpperCase() === "APPROVED" ? "success" : "warning"}>
                            {META_STATUS_KEY[String(row.status).toUpperCase()]
                              ? t(META_STATUS_KEY[String(row.status).toUpperCase()])
                              : row.status ?? "—"}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => {
                              setEditName(row.name);
                              setEditBody("");
                            }}
                            style={{ fontSize: 12, background: "transparent", border: "none", cursor: "pointer" }}
                          >
                            {t("common.edit")}
                          </button>
                          <button
                            type="button"
                            onClick={() => delM.mutate({ name: row.name, language: row.language })}
                            style={{ fontSize: 12, background: "transparent", border: "none", cursor: "pointer" }}
                          >
                            {t("common.delete")}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div style={{ marginTop: 16, borderTop: "1px solid var(--border)", paddingTop: 12 }}>
                  <h3 style={{ fontSize: 13, fontWeight: 600 }}>{t("connections.editExtra")}</h3>
                  <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {t("connections.editExtraBody")}
                  </p>
                  <label style={{ fontSize: 12 }}>
                    {t("connections.namePlusBody")}
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder={t("connections.extraNamePh")} style={field} />
                    <textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} rows={2} style={field} />
                  </label>
                  <button type="button" disabled={patchM.isPending || !editName.trim() || !editBody.trim()} onClick={() => patchM.mutate()}>
                    {t("connections.sendEdit")}
                  </button>
                </div>
              </>
            ) : null}
          </Card>
        </div>
      )}

      {tab === "avancado" && (
        <Card style={{ padding: 16 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("connections.waFormTitle")}</h2>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
            {t("connections.waFormBody")}
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            <input value={flowName} onChange={(e) => setFlowName(e.target.value)} style={{ ...field, maxWidth: 220 }} />
            <button type="button" disabled={flowM.isPending} onClick={() => flowM.mutate()}>
              {t("connections.createAndPublish")}
            </button>
          </div>
          <ul style={{ fontSize: 12, marginTop: 8, color: "var(--text-muted)" }}>
            {(flowsQ.data?.flows ?? []).slice(0, 8).map((f: any) => (
              <li key={f.id ?? f.name}>
                {f.name ?? f.id} — {f.status ?? "—"}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        height: 30,
        padding: "0 14px",
        borderRadius: "var(--radius-pill)",
        border: "none",
        background: active ? "var(--bg-surface)" : "transparent",
        color: active ? "var(--text-primary)" : "var(--text-muted)",
        fontSize: 13,
        fontWeight: 500,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function GuideRow({
  done,
  label,
  hint,
  action,
  onAction,
}: {
  done: boolean;
  label: string;
  hint?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex items-center justify-between" style={{ gap: 8 }}>
      <div className="flex items-center" style={{ gap: 8 }}>
        <span style={{ fontSize: 14 }}>{done ? "✓" : "○"}</span>
        <div>
          <div style={{ fontSize: 13, color: "var(--text-primary)" }}>{label}</div>
          {hint && <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{hint}</div>}
        </div>
      </div>
      {action && onAction && (
        <button
          type="button"
          onClick={onAction}
          style={{
            height: 28,
            padding: "0 10px",
            borderRadius: "var(--radius-pill)",
            border: "1px solid var(--border-strong)",
            background: "var(--bg-surface)",
            color: "var(--text-primary)",
            fontSize: 12,
            fontWeight: 500,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          {action}
        </button>
      )}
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
