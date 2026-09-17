import * as React from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/empty-state";
import {
  createBroadcastWhatsAppTemplate,
  deleteBroadcastWhatsAppTemplate,
  getBroadcastWorkspaceState,
  listBroadcastRecipients,
  listBroadcastWhatsAppTemplates,
  listWorkspaceBroadcasts,
  sendWorkspaceBroadcast,
} from "@/lib/zernio-broadcasts.functions";
import { evolutionChannelLabel, isApprovedMetaTemplateStatus } from "@/lib/broadcast-logic";
import {
  allVisibleSelected,
  deselectAllVisible,
  pruneSelectionToVisible,
  selectAllVisible,
  toggleRecipientId,
  visibleRecipientIds,
} from "@/features/broadcast/broadcast-selection";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";
import { isNativeTemplateName } from "@/lib/meta-automation-template";

type Platform = "whatsapp" | "instagram" | "facebook";

type Recipient = {
  id: string;
  name: string;
  identifier: string;
  kind: "phone" | "contactId";
  tags: string[];
  stage: string | null;
};

type WaTemplate = {
  name: string;
  language: string;
  category: string | null;
  status: string | null;
  components: Array<{ type?: string; text?: string }>;
};

function platformLabelKey(platform: string): MessageKey {
  if (platform === "instagram") return "broadcast.platformInstagram";
  if (platform === "facebook") return "broadcast.platformFacebook";
  return "broadcast.platformWhatsapp";
}

const META_STATUS_KEY: Record<string, MessageKey> = {
  PENDING: "connections.metaPending",
  APPROVED: "connections.metaApproved",
  REJECTED: "connections.metaRejected",
  IN_APPEAL: "connections.metaAppeal",
  PAUSED: "connections.metaPaused",
  DISABLED: "connections.metaDisabled",
  PENDING_DELETION: "connections.metaDeleting",
};

function templateBodyText(tpl: WaTemplate): string {
  const body = (tpl.components ?? []).find(
    (c) => String(c?.type ?? "").toUpperCase() === "BODY",
  );
  return typeof body?.text === "string" ? body.text : "";
}

function countTemplateVars(text: string): number {
  let max = 0;
  const re = /\{\{\s*(\d+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) max = Math.max(max, parseInt(m[1], 10));
  return max;
}

function renderTemplateBody(text: string, params: string[]): string {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (whole, n) => {
    const v = params[parseInt(n, 10) - 1];
    return v && v.trim() ? v : whole;
  });
}

const input: React.CSSProperties = {
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "8px 10px",
  background: "var(--bg-base)",
  color: "var(--text-primary)",
  fontSize: 13,
};

const label: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 };

const primary: React.CSSProperties = {
  height: 36,
  borderRadius: "var(--radius-pill)",
  border: "none",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};

export function BroadcastPage() {
  const { t } = useLocale();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const stateFn = useServerFn(getBroadcastWorkspaceState);
  const recipientsFn = useServerFn(listBroadcastRecipients);
  const historyFn = useServerFn(listWorkspaceBroadcasts);
  const sendFn = useServerFn(sendWorkspaceBroadcast);
  const listTplFn = useServerFn(listBroadcastWhatsAppTemplates);
  const createTplFn = useServerFn(createBroadcastWhatsAppTemplate);
  const deleteTplFn = useServerFn(deleteBroadcastWhatsAppTemplate);

  const [accountId, setAccountId] = React.useState("");
  const [platform, setPlatform] = React.useState<Platform>("whatsapp");
  const [name, setName] = React.useState(() => t("broadcast.defaultName"));
  const [message, setMessage] = React.useState("");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [search, setSearch] = React.useState("");
  const [tagFilter, setTagFilter] = React.useState("");
  const [templateName, setTemplateName] = React.useState("");
  const [templateLang, setTemplateLang] = React.useState("");
  const [templateParams, setTemplateParams] = React.useState<string[]>([]);
  const [showCreate, setShowCreate] = React.useState(false);
  const [showManage, setShowManage] = React.useState(false);
  const [newTplName, setNewTplName] = React.useState("");
  const [newTplBody, setNewTplBody] = React.useState("");
  const [newTplCategory, setNewTplCategory] = React.useState<"MARKETING" | "UTILITY">("MARKETING");
  const [newTplLanguage, setNewTplLanguage] = React.useState("pt_BR");

  const stateQ = useQuery({
    queryKey: ["broadcast-workspace-state"],
    queryFn: () => stateFn(),
    retry: false,
  });
  const historyQ = useQuery({
    queryKey: ["broadcast-history"],
    queryFn: () => historyFn(),
    enabled: Boolean(stateQ.data?.canSend),
  });
  const tplQ = useQuery({
    queryKey: ["broadcast-wa-templates"],
    queryFn: () => listTplFn(),
    enabled: Boolean(stateQ.data?.hasOfficialWhatsapp) && platform === "whatsapp",
    retry: false,
  });

  const channels = stateQ.data?.officialChannels ?? [];
  React.useEffect(() => {
    if (!accountId && channels[0]?.account_id) {
      setAccountId(channels[0].account_id);
      setPlatform((channels[0].platform as Platform) || "whatsapp");
    }
  }, [accountId, channels]);

  const recQ = useQuery({
    queryKey: ["broadcast-recipients", accountId, platform, search, tagFilter],
    queryFn: () =>
      recipientsFn({
        data: {
          accountId,
          platform,
          search,
          tag: tagFilter.trim() || undefined,
        },
      }),
    enabled: Boolean(accountId) && Boolean(stateQ.data?.canSend),
  });

  const recipients = (recQ.data?.recipients ?? []) as Recipient[];

  const visibleIds = React.useMemo(() => visibleRecipientIds(recipients), [recipients]);
  const visibleKey = visibleIds.join(",");

  React.useEffect(() => {
    setSelected((prev) => pruneSelectionToVisible(prev, visibleIds));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey]);

  const tags = recQ.data?.availableTags ?? [];
  const templates = (tplQ.data?.templates ?? []) as WaTemplate[];
  const approvedTemplates = templates.filter((tpl) =>
    isApprovedMetaTemplateStatus(typeof tpl.status === "string" ? tpl.status : null),
  );
  const pickedTemplate = approvedTemplates.find(
    (tpl) => tpl.name === templateName && tpl.language === templateLang,
  );
  const varCount = pickedTemplate ? countTemplateVars(templateBodyText(pickedTemplate)) : 0;

  React.useEffect(() => {
    if (!pickedTemplate) {
      setTemplateParams([]);
      return;
    }
    setTemplateParams(new Array(countTemplateVars(templateBodyText(pickedTemplate))).fill(""));
  }, [pickedTemplate?.name, pickedTemplate?.language]);

  const createTpl = useMutation({
    mutationFn: () =>
      createTplFn({
        data: {
          name: newTplName,
          category: newTplCategory,
          language: newTplLanguage,
          body: newTplBody,
        },
      }),
    onSuccess: () => {
      toast.success(t("broadcast.templateCreated"));
      setShowCreate(false);
      setShowManage(true);
      setNewTplName("");
      setNewTplBody("");
      qc.invalidateQueries({ queryKey: ["broadcast-wa-templates"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteTpl = useMutation({
    mutationFn: (p: { name: string; language?: string }) => deleteTplFn({ data: p }),
    onSuccess: (_data, vars) => {
      toast.success(t("broadcast.templateDeleted"));
      if (vars.name === templateName) {
        setTemplateName("");
        setTemplateLang("");
      }
      qc.invalidateQueries({ queryKey: ["broadcast-wa-templates"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const send = useMutation({
    mutationFn: () => {
      const chosen = recipients.filter((r) => selected.has(r.id));
      const preview = pickedTemplate
        ? renderTemplateBody(templateBodyText(pickedTemplate), templateParams)
        : message;
      return sendFn({
        data: {
          accountId,
          platform,
          name,
          message: preview,
          template:
            platform === "whatsapp" && pickedTemplate
              ? {
                  name: pickedTemplate.name,
                  language: pickedTemplate.language,
                  bodyParams: templateParams.map((p) => p.trim()),
                }
              : undefined,
          phones: chosen.filter((c) => c.kind === "phone").map((c) => c.identifier),
          contactIds: chosen.filter((c) => c.kind === "contactId").map((c) => c.id),
        },
      });
    },
    onSuccess: () => {
      toast.success(t("broadcast.started"));
      setSelected(new Set());
      qc.invalidateQueries({ queryKey: ["broadcast-history"] });
    },
    onError: (e: Error) => toast.error(e.message ?? t("broadcast.sendFail")),
  });

  const frozen = Boolean(stateQ.data && !stateQ.data.canSend);
  const disabled = frozen;

  const canSubmit =
    !send.isPending &&
    !disabled &&
    selected.size > 0 &&
    (platform === "whatsapp" ? Boolean(pickedTemplate) : Boolean(message.trim()));

  const allSelected = allVisibleSelected(selected, visibleIds);

  if (stateQ.isLoading) {
    return <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("common.loading")}</p>;
  }

  if (stateQ.isError) {
    return (
      <EmptyState
        title={t("broadcast.managersOnlyTitle")}
        description={t("broadcast.managersOnlyBody")}
      />
    );
  }

  if (!stateQ.data?.canSend && !stateQ.data?.evolutionOnly) {
    return (
      <EmptyState
        title={t("broadcast.noCloudTitle")}
        description={t("broadcast.noCloudBody")}
        action={{
          label: t("broadcast.goConnections"),
          onClick: () => navigate({ to: "/connections" }),
        }}
      />
    );
  }

  const evoLabel = evolutionChannelLabel(stateQ.data?.evolutionDisplay ?? null);

  return (
    <div className="flex flex-col" style={{ gap: 16, maxWidth: 720 }}>
      <div>
        <Link to="/conversations-chat" style={{ fontSize: 12, color: "var(--brand-400)" }}>
          ← {t("broadcast.backToInbox")}
        </Link>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginTop: 8 }}>{t("broadcast.title")}</h1>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
          {t("broadcast.subtitle")}
        </p>
      </div>

      {frozen ? (
        <Card style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 600 }}>{t("broadcast.officialRequiredTitle")}</div>
          <p style={{ fontSize: 13, color: "var(--text-muted)", margin: 0, lineHeight: 1.45 }}>
            {t("broadcast.officialRequiredBody")}
          </p>
        </Card>
      ) : null}

      {stateQ.data?.hasEvolution && !frozen ? (
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
          {t("broadcast.qrNotIncluded")}
        </p>
      ) : null}

      <Card style={{ padding: 16, opacity: frozen ? 0.72 : 1 }}>
        <div className="flex flex-col" style={{ gap: 12 }}>
          <label style={label}>
            {t("broadcast.channel")}
            {frozen ? (
              <input
                readOnly
                disabled
                value={
                  evoLabel
                    ? `${t("broadcast.frozenChannel")} · ${evoLabel}`
                    : t("broadcast.frozenChannel")
                }
                style={input}
              />
            ) : (
              <select
                value={`${platform}:${accountId}`}
                onChange={(e) => {
                  const [p, id] = e.target.value.split(":");
                  setPlatform(p as Platform);
                  setAccountId(id);
                  setSelected(new Set());
                  setTagFilter("");
                  setTemplateName("");
                  setTemplateLang("");
                }}
                style={input}
              >
                {channels.map((c) => (
                  <option key={c.account_id} value={`${c.platform}:${c.account_id}`}>
                    {t(platformLabelKey(c.platform))} · {c.username || c.display_name || c.account_id}
                  </option>
                ))}
              </select>
            )}
          </label>
          <label style={label}>
            {t("broadcast.internalName")}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={disabled}
              style={input}
            />
          </label>

          {platform === "whatsapp" && !frozen ? (
            <div className="flex flex-col" style={{ gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{t("broadcast.template")}</div>
              <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                {t("broadcast.templateHint")}
              </p>
              <select
                value={pickedTemplate ? `${pickedTemplate.name}::${pickedTemplate.language}` : ""}
                onChange={(e) => {
                  const [n, lang] = e.target.value.split("::");
                  setTemplateName(n ?? "");
                  setTemplateLang(lang ?? "");
                }}
                style={input}
              >
                <option value="">{t("broadcast.pickTemplate")}</option>
                {approvedTemplates.map((tpl) => (
                  <option key={`${tpl.name}:${tpl.language}`} value={`${tpl.name}::${tpl.language}`}>
                    {tpl.name} · {tpl.language}
                  </option>
                ))}
              </select>
              {tplQ.isSuccess && approvedTemplates.length === 0 ? (
                <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                  {t("broadcast.noApprovedTemplates")}
                </p>
              ) : null}
              {pickedTemplate && varCount > 0
                ? Array.from({ length: varCount }, (_, i) => (
                    <label key={i} style={label}>
                      {t("broadcast.templateVars", { n: `{{${i + 1}}}` })}
                      <input
                        value={templateParams[i] ?? ""}
                        onChange={(e) => {
                          const next = [...templateParams];
                          next[i] = e.target.value;
                          setTemplateParams(next);
                        }}
                        style={input}
                      />
                    </label>
                  ))
                : null}
              <div className="flex flex-wrap" style={{ gap: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowCreate((v) => !v)}
                  style={{
                    background: "transparent",
                    border: 0,
                    color: "var(--brand-400)",
                    fontSize: 12,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  {t("broadcast.createTemplate")}
                </button>
                <button
                  type="button"
                  onClick={() => setShowManage((v) => !v)}
                  style={{
                    background: "transparent",
                    border: 0,
                    color: "var(--brand-400)",
                    fontSize: 12,
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  {showManage ? t("broadcast.hideManageTemplates") : t("broadcast.manageTemplates")}
                </button>
              </div>
              {showCreate ? (
                <div className="flex flex-col" style={{ gap: 8, padding: 10, border: "1px dashed var(--border)", borderRadius: 8 }}>
                  <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                    {t("broadcast.createTemplateHint")}
                  </p>
                  <input
                    value={newTplName}
                    onChange={(e) => setNewTplName(e.target.value)}
                    placeholder={t("broadcast.templateName")}
                    style={input}
                  />
                  <select
                    value={newTplCategory}
                    onChange={(e) => setNewTplCategory(e.target.value as "MARKETING" | "UTILITY")}
                    style={input}
                  >
                    <option value="MARKETING">{t("broadcast.catMarketing")}</option>
                    <option value="UTILITY">{t("broadcast.catUtility")}</option>
                  </select>
                  <select
                    value={newTplLanguage}
                    onChange={(e) => setNewTplLanguage(e.target.value)}
                    style={input}
                  >
                    <option value="pt_BR">{t("broadcast.langPt")}</option>
                    <option value="en_US">{t("broadcast.langEn")}</option>
                    <option value="es">{t("broadcast.langEs")}</option>
                  </select>
                  <textarea
                    value={newTplBody}
                    onChange={(e) => setNewTplBody(e.target.value)}
                    rows={4}
                    placeholder={t("broadcast.templateBody")}
                    style={input}
                  />
                  <button
                    type="button"
                    disabled={createTpl.isPending || !newTplName.trim() || !newTplBody.trim()}
                    onClick={() => createTpl.mutate()}
                    style={primary}
                  >
                    {createTpl.isPending ? t("broadcast.submittingTemplate") : t("broadcast.submitTemplate")}
                  </button>
                </div>
              ) : null}
              {showManage ? (
                <div
                  className="flex flex-col"
                  style={{ gap: 6, padding: 10, border: "1px solid var(--border)", borderRadius: 8, maxHeight: 240, overflow: "auto" }}
                >
                  {tplQ.isLoading ? (
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>{t("common.loading")}</p>
                  ) : templates.length === 0 ? (
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                      {t("broadcast.noApprovedTemplates")}
                    </p>
                  ) : (
                    templates.map((tpl) => {
                      const approved = isApprovedMetaTemplateStatus(
                        typeof tpl.status === "string" ? tpl.status : null,
                      );
                      const native = isNativeTemplateName(tpl.name);
                      const statusKey = META_STATUS_KEY[String(tpl.status ?? "").toUpperCase()];
                      return (
                        <div
                          key={`${tpl.name}:${tpl.language}`}
                          className="flex items-center justify-between"
                          style={{ gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)" }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600 }}>{tpl.name}</div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                              {tpl.language}
                              {" · "}
                              {statusKey ? t(statusKey) : tpl.status ?? "—"}
                              {native ? ` · ${t("broadcast.nativeTemplateHint")}` : ""}
                            </div>
                          </div>
                          <div className="flex items-center" style={{ gap: 8, flexShrink: 0 }}>
                            {approved ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setTemplateName(tpl.name);
                                  setTemplateLang(tpl.language);
                                }}
                                style={{
                                  background: "transparent",
                                  border: 0,
                                  color: "var(--brand-400)",
                                  fontSize: 12,
                                  cursor: "pointer",
                                  padding: 0,
                                }}
                              >
                                {t("broadcast.useTemplate")}
                              </button>
                            ) : null}
                            {!native ? (
                              <button
                                type="button"
                                disabled={deleteTpl.isPending}
                                onClick={() => {
                                  if (!window.confirm(t("broadcast.confirmDeleteTemplate"))) return;
                                  deleteTpl.mutate({ name: tpl.name, language: tpl.language });
                                }}
                                style={{
                                  background: "transparent",
                                  border: 0,
                                  color: "var(--text-muted)",
                                  fontSize: 12,
                                  cursor: "pointer",
                                  padding: 0,
                                }}
                              >
                                {t("common.delete")}
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <label style={label}>
              {t("broadcast.message")}
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                disabled={disabled}
                style={input}
              />
            </label>
          )}

          <div className="flex flex-wrap" style={{ gap: 8 }}>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("broadcast.searchRecipient")}
              disabled={disabled}
              style={{ ...input, flex: 1, minWidth: 160 }}
            />
            <div style={{ ...label, flex: 1, minWidth: 160 }}>
              <span>{t("broadcast.filterByTag")}</span>
              <select
                value={tagFilter}
                onChange={(e) => {
                  setTagFilter(e.target.value);
                  setSelected(new Set());
                }}
                disabled={disabled || tags.length === 0}
                style={input}
                aria-label={t("broadcast.filterByTag")}
              >
                <option value="">{t("broadcast.allTags")}</option>
                {tags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {platform !== "whatsapp" ? (
            <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
              {t("broadcast.recipientsTagsHint")}
            </p>
          ) : null}
          <div className="flex items-center" style={{ gap: 10, fontSize: 12, color: "var(--text-muted)" }}>
            <label className="flex items-center" style={{ gap: 6, cursor: frozen ? "default" : "pointer" }}>
              <input
                type="checkbox"
                disabled={disabled || recipients.length === 0}
                checked={allSelected}
                onChange={() => {
                  setSelected((prev) =>
                    allSelected ? deselectAllVisible(prev, visibleIds) : selectAllVisible(prev, visibleIds),
                  );
                }}
              />
              {allSelected ? t("broadcast.deselectAll") : t("broadcast.selectAll")}
            </label>
            <span>
              {t("broadcast.selectedCount", { n: selected.size, total: recipients.length })}
            </span>
          </div>
          <p style={{ fontSize: 11, color: "var(--text-muted)", margin: 0 }}>
            {t("broadcast.recipientLimit")}
          </p>
          <div style={{ maxHeight: 280, overflow: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            {frozen ? (
              <p style={{ padding: 12, fontSize: 13, color: "var(--text-muted)" }}>{t("broadcast.nobody")}</p>
            ) : recQ.isLoading ? (
              <p style={{ padding: 12, fontSize: 13, color: "var(--text-muted)" }}>{t("broadcast.loadingList")}</p>
            ) : recipients.length === 0 ? (
              <p style={{ padding: 12, fontSize: 13, color: "var(--text-muted)" }}>{t("broadcast.nobody")}</p>
            ) : (
              recipients.map((r) => (
                <label
                  key={r.id}
                  className="flex items-center"
                  style={{
                    gap: 8,
                    padding: "8px 10px",
                    borderBottom: "1px solid var(--border)",
                    fontSize: 13,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selected.has(r.id)}
                    onChange={() => setSelected((prev) => toggleRecipientId(prev, r.id))}
                  />
                  <span style={{ fontWeight: 500, flex: 1, minWidth: 0 }}>{r.name || r.identifier}</span>
                  {r.tags.length > 0 ? (
                    <span style={{ color: "var(--text-muted)", fontSize: 11 }}>
                      {r.tags.join(", ")}
                    </span>
                  ) : null}
                  <span style={{ color: "var(--text-muted)" }}>{r.identifier}</span>
                </label>
              ))
            )}
          </div>
          {frozen ? (
            <button
              type="button"
              onClick={() => navigate({ to: "/connections" })}
              style={primary}
            >
              {t("broadcast.goConnections")}
            </button>
          ) : (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => send.mutate()}
              style={{ ...primary, opacity: canSubmit ? 1 : 0.65, cursor: canSubmit ? "pointer" : "not-allowed" }}
            >
              {send.isPending ? t("broadcast.sending") : t("broadcast.sendNow")}
            </button>
          )}
        </div>
      </Card>

      {!frozen ? (
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 600 }}>{t("broadcast.history")}</h2>
          <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            {t("broadcast.historyHint")}{" "}
            <Link to="/reports" search={{ tab: "inbox", period: "7d" }} style={{ color: "var(--brand-400)" }}>
              {t("broadcast.reportsInbox")}
            </Link>
            .
          </p>
          <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
            {(historyQ.data?.broadcasts ?? []).length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--text-muted)" }}>{t("broadcast.noneYet")}</p>
            ) : (
              (historyQ.data?.broadcasts ?? []).map((b: { id?: string; name?: string; platform?: string; status?: string; sent?: number; failed?: number }) => (
                <Card key={b.id} style={{ padding: 12 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{b.name}</div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                    {t(platformLabelKey(b.platform ?? ""))} · {b.status}
                    {b.sent != null ? ` · ${t("broadcast.sentCount", { n: b.sent })}` : ""}
                    {b.failed != null ? ` · ${t("broadcast.failedCount", { n: b.failed })}` : ""}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
