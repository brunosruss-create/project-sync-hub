import * as React from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Bot,
  Send,
  X,
  ArrowRight,
  CheckCircle2,
  UserCircle,
} from "lucide-react";

import { ManagerOnly } from "@/components/manager-only";
import { HintCallout } from "@/components/field-hint";
import { MAX_AI_CUSTOM_QUESTIONS } from "@/features/settings/workspace/workspace-types";
import { SettingsLayout } from "@/features/settings/settings-layout";
import { TimeSelect } from "@/components/time-select";
import { Card } from "@/components/ui/card";
import {
  getWorkspaceAiConfig,
  updateWorkspaceAiConfig,
  getWorkspaceAiStats,
} from "@/lib/onboarding.functions";
import { aiRespond } from "@/lib/ai-respond.functions";
import { getFollowupStats } from "@/lib/lead-followup.functions";
import { supabase } from "@/integrations/supabase/client";
import { FIELD_LABELS } from "@/lib/field-labels";
import { ToggleRow, SmallToggle } from "@/components/toggle-row";
import { BUSINESS_TIMEZONES } from "@/i18n/timezones";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

export const Route = createFileRoute("/_authenticated/ai-agent")({
  component: () => (
    <ManagerOnly>
      <AIAgentPage />
    </ManagerOnly>
  ),
});

const TONES = ["Formal", "Amigável", "Casual"] as const;
type Tone = (typeof TONES)[number];

// UI key (Seg/Ter/...) ↔ chave persistida no banco (monday/tuesday/...)
const DAYS = [
  { key: "monday", labelKey: "days.monShort" as const },
  { key: "tuesday", labelKey: "days.tueShort" as const },
  { key: "wednesday", labelKey: "days.wedShort" as const },
  { key: "thursday", labelKey: "days.thuShort" as const },
  { key: "friday", labelKey: "days.friShort" as const },
  { key: "saturday", labelKey: "days.satShort" as const },
  { key: "sunday", labelKey: "days.sunShort" as const },
] as const;

type DayCfg = { enabled: boolean; start: string; end: string };
type WorkingHours = Record<string, DayCfg>;

const DEFAULT_HOURS: WorkingHours = Object.fromEntries(
  DAYS.map((d) => [
    d.key,
    { enabled: d.key !== "sunday", start: "08:00", end: "20:00" },
  ]),
);

const ALWAYS_OPEN_HOURS: WorkingHours = Object.fromEntries(
  DAYS.map((d) => [d.key, { enabled: true, start: "00:00", end: "23:59" }]),
);

function isAlwaysOpen(h: WorkingHours): boolean {
  return DAYS.every((d) => {
    const cfg = h[d.key];
    return cfg?.enabled === true && cfg.start === "00:00" && cfg.end === "23:59";
  });
}

function AIAgentPage() {
  const { t } = useLocale();
  const qc = useQueryClient();
  const getConfigFn = useServerFn(getWorkspaceAiConfig);
  const updateConfigFn = useServerFn(updateWorkspaceAiConfig);
  const getStatsFn = useServerFn(getWorkspaceAiStats);
  const getFollowupStatsFn = useServerFn(getFollowupStats);
  const aiRespondFn = useServerFn(aiRespond);

  const configQ = useQuery({
    queryKey: ["workspace-ai-config"],
    queryFn: () => getConfigFn(),
  });
  const statsQ = useQuery({
    queryKey: ["workspace-ai-stats"],
    queryFn: () => getStatsFn(),
    refetchInterval: 60_000,
  });
  const followupStatsQ = useQuery({
    queryKey: ["followup-stats"],
    queryFn: () => getFollowupStatsFn(),
    refetchInterval: 60_000,
  });
  const servicesQ = useQuery({
    queryKey: ["my-services"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("id,name")
        .order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const [active, setActive] = React.useState(true);
  const [name, setName] = React.useState("Sofia");
  const [tone, setTone] = React.useState<Tone>("Amigável");
  const [prompt, setPrompt] = React.useState("");
  const [maxMessages, setMaxMessages] = React.useState(5);
  const [handoffMode, setHandoffMode] = React.useState<"off" | "collect">("off");
  const [keywords, setKeywords] = React.useState<string[]>([]);
  const [kwInput, setKwInput] = React.useState("");
  const [autoSchedule, setAutoSchedule] = React.useState(false);
  const [scheduleInstr, setScheduleInstr] = React.useState("");
  const [enabledServices, setEnabledServices] = React.useState<string[]>([]);
  const [hours, setHours] = React.useState<WorkingHours>(DEFAULT_HOURS);
  const [alwaysOpen, setAlwaysOpen] = React.useState(false);
  const hoursBeforeAlwaysOpen = React.useRef<WorkingHours | null>(null);
  const [offHoursEnabled, setOffHoursEnabled] = React.useState(true);
  const [offHoursMsg, setOffHoursMsg] = React.useState("");
  const [timezone, setTimezone] = React.useState("America/Sao_Paulo");
  const [tester, setTester] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  // === NOVOS CAMPOS COMPORTAMENTAIS ===
  const [introduceByName, setIntroduceByName] = React.useState(true);
  const [declareAsAi, setDeclareAsAi] = React.useState(false);
  const [mentionBusiness, setMentionBusiness] = React.useState(true);
  const [multipleProfs, setMultipleProfs] = React.useState(false);
  const [canReschedule, setCanReschedule] = React.useState(false);
  const [canCancel, setCanCancel] = React.useState(false);
  const [minAdvanceHours, setMinAdvanceHours] = React.useState(2);
  const [maxQuestions, setMaxQuestions] = React.useState(1);
  const [shareContactInfo, setShareContactInfo] = React.useState(true);
  // Resgate de leads (follow-up)
  const [followupEnabled, setFollowupEnabled] = React.useState(false);
  const [followupMaxAttempts, setFollowupMaxAttempts] = React.useState(3);
  const [followupGhostHours, setFollowupGhostHours] = React.useState(4);
  const [followupNoShowHours, setFollowupNoShowHours] = React.useState(4);
  const [followupOnGhost, setFollowupOnGhost] = React.useState(true);
  const [followupOnNoShow, setFollowupOnNoShow] = React.useState(true);
  const [followupRespectAiHours, setFollowupRespectAiHours] = React.useState(true);
  const [qualifiedCriteria, setQualifiedCriteria] = React.useState("");
  const [disqualifiedCriteria, setDisqualifiedCriteria] = React.useState("");

  // === INFORMAÇÕES A COLETAR (campos do sistema + perguntas personalizadas) ===
  const [requiredFields, setRequiredFields] = React.useState<string[]>([]);
  // Só true quando o tenant realmente mexeu nos checkboxes (ou já vinha
  // customizado do banco) — evita que salvar qualquer outra coisa da página
  // grave os defaults do segmento como se fossem escolha do tenant.
  const [requiredFieldsTouched, setRequiredFieldsTouched] = React.useState(false);
  const [segmentDefaultFields, setSegmentDefaultFields] = React.useState<string[]>([]);
  const [customQuestions, setCustomQuestions] = React.useState<string[]>([]);
  const [cqInput, setCqInput] = React.useState("");

  // Hidrata form quando config chega
  React.useEffect(() => {
    const c = configQ.data?.config;
    if (!c || hydrated) return;
    setActive(!!c.ai_enabled);
    setName(c.ai_assistant_name ?? "Sofia");
    setTone(((c.ai_tone as Tone) ?? "Amigável") as Tone);
    setPrompt(c.ai_custom_prompt ?? "");
    setMaxMessages(c.ai_transfer_after_messages ?? 5);
    setHandoffMode((c as { ai_handoff_mode?: string }).ai_handoff_mode === "collect" ? "collect" : "off");
    setKeywords(
      Array.isArray(c.ai_transfer_keywords) ? (c.ai_transfer_keywords as string[]) : [],
    );
    setAutoSchedule(!!c.ai_schedule_enabled);
    setScheduleInstr(c.ai_schedule_instruction ?? "");
    const wh = (c.ai_working_hours ?? null) as WorkingHours | null;
    const resolvedHours = wh ? { ...DEFAULT_HOURS, ...wh } : DEFAULT_HOURS;
    setHours(resolvedHours);
    setAlwaysOpen(isAlwaysOpen(resolvedHours));
    setOffHoursEnabled(c.ai_out_of_hours_enabled ?? false);
    setOffHoursMsg(c.ai_out_of_hours_message ?? "");
    const cAny = c as Record<string, unknown>;
    const ids = cAny.ai_enabled_service_ids;
    if (Array.isArray(ids)) setEnabledServices(ids as string[]);
    const tz =
      (cAny.ai_timezone as string | undefined) ||
      (cAny.business_timezone as string | undefined) ||
      "America/Sao_Paulo";
    setTimezone(tz);
    // Novos campos comportamentais
    setIntroduceByName((cAny.ai_introduce_by_name as boolean | undefined) ?? true);
    setDeclareAsAi((cAny.ai_declare_as_ai as boolean | undefined) ?? false);
    setMentionBusiness((cAny.ai_mention_business_name as boolean | undefined) ?? true);
    setMultipleProfs((cAny.ai_has_multiple_professionals as boolean | undefined) ?? false);
    setCanReschedule((cAny.ai_can_reschedule as boolean | undefined) ?? false);
    setCanCancel((cAny.ai_can_cancel as boolean | undefined) ?? false);
    setMinAdvanceHours((cAny.ai_min_advance_hours as number | undefined) ?? 2);
    setMaxQuestions((cAny.ai_max_questions_per_message as number | undefined) ?? 1);
    setShareContactInfo((cAny.ai_can_share_contact_info as boolean | undefined) ?? true);
    const segDefaults = Array.isArray(configQ.data?.segment?.default_required_fields)
      ? (configQ.data!.segment!.default_required_fields as string[])
      : [];
    setSegmentDefaultFields(segDefaults);
    const rf = cAny.ai_required_fields;
    setRequiredFields(rf == null ? segDefaults : (rf as string[]));
    setRequiredFieldsTouched(rf != null);
    setCustomQuestions(
      Array.isArray(cAny.ai_custom_questions) ? (cAny.ai_custom_questions as string[]) : [],
    );
    setFollowupEnabled((cAny.followup_enabled as boolean | undefined) ?? false);
    setFollowupMaxAttempts((cAny.followup_max_attempts as number | undefined) ?? 3);
    setFollowupGhostHours((cAny.followup_ghost_hours as number | undefined) ?? 4);
    setFollowupNoShowHours((cAny.followup_no_show_hours as number | undefined) ?? 4);
    setFollowupOnGhost((cAny.followup_on_ghost as boolean | undefined) ?? true);
    setFollowupOnNoShow((cAny.followup_on_no_show as boolean | undefined) ?? true);
    setFollowupRespectAiHours((cAny.followup_respect_ai_hours as boolean | undefined) ?? true);
    setQualifiedCriteria((cAny.followup_qualified_criteria as string | null | undefined) ?? "");
    setDisqualifiedCriteria((cAny.followup_disqualified_criteria as string | null | undefined) ?? "");
    setHydrated(true);
  }, [configQ.data, hydrated]);

  const toggleAlwaysOpen = (checked: boolean) => {
    if (checked) {
      hoursBeforeAlwaysOpen.current = hours;
      setHours(ALWAYS_OPEN_HOURS);
    } else {
      setHours(hoursBeforeAlwaysOpen.current ?? DEFAULT_HOURS);
    }
    setAlwaysOpen(checked);
  };

  const saveMutation = useMutation({
    mutationFn: () => {
      if (customQuestions.length > MAX_AI_CUSTOM_QUESTIONS) {
        throw new Error(t("aiAgent.customQuestionsLimit"));
      }
      return updateConfigFn({
        data: {
          ai_enabled: active,
          ai_assistant_name: name,
          ai_tone: tone,
          ai_custom_prompt: prompt || null,
          ai_transfer_keywords: keywords,
          ai_transfer_after_messages: maxMessages,
          ai_handoff_mode: handoffMode,
          ai_schedule_enabled: autoSchedule,
          ai_schedule_instruction: scheduleInstr || null,
          ai_working_hours: hours,
          ai_out_of_hours_enabled: offHoursEnabled,
          ai_out_of_hours_message: offHoursMsg,
          ai_enabled_service_ids: enabledServices,
          ai_timezone: timezone,
          ai_introduce_by_name: introduceByName,
          ai_declare_as_ai: declareAsAi,
          ai_mention_business_name: mentionBusiness,
          ai_has_multiple_professionals: multipleProfs,
          ai_can_reschedule: canReschedule,
          ai_can_cancel: canCancel,
          ai_min_advance_hours: minAdvanceHours,
          ai_max_questions_per_message: maxQuestions,
          ai_can_share_contact_info: shareContactInfo,
          ai_required_fields: requiredFieldsTouched ? requiredFields : null,
          ai_custom_questions: customQuestions,
          followup_enabled: followupEnabled,
          followup_max_attempts: followupMaxAttempts,
          followup_ghost_hours: followupGhostHours,
          followup_no_show_hours: followupNoShowHours,
          followup_on_ghost: followupOnGhost,
          followup_on_no_show: followupOnNoShow,
          followup_respect_ai_hours: followupRespectAiHours,
          followup_qualified_criteria: qualifiedCriteria.trim() || null,
          followup_disqualified_criteria: disqualifiedCriteria.trim() || null,
        },
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workspace-ai-config"] });
      qc.invalidateQueries({ queryKey: ["workspace-profile"] });
      toast.success(t("aiAgent.saved"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : t("aiAgent.saveFail")),
  });

  // Sugestões do segmento + qualquer campo já marcado antes (segmento pode ter
  // mudado depois, ou o super-admin ajustou os defaults — não some silenciosamente
  // um requisito que já estava ativo).
  const visibleFieldKeys = React.useMemo(
    () => Array.from(new Set([...segmentDefaultFields, ...requiredFields])),
    [segmentDefaultFields, requiredFields],
  );

  const stats = [
    { label: t("aiAgent.kpiToday"), value: String(statsQ.data?.messages_today ?? 0) },
    { label: t("aiAgent.kpiTransfers"), value: String(statsQ.data?.transfers_today ?? 0) },
    { label: t("aiAgent.kpiErrors"), value: String(statsQ.data?.errors_today ?? 0) },
  ];

  const addKeyword = () => {
    const v = kwInput.trim();
    if (!v) return;
    if (!keywords.includes(v)) setKeywords([...keywords, v]);
    setKwInput("");
  };

  const addCustomQuestion = () => {
    if (customQuestions.length >= MAX_AI_CUSTOM_QUESTIONS) {
      toast.error(t("aiAgent.customQuestionsLimit"));
      return;
    }
    const v = cqInput.trim();
    if (!v) return;
    if (!customQuestions.includes(v)) setCustomQuestions([...customQuestions, v]);
    setCqInput("");
  };

  const customQuestionsAtLimit = customQuestions.length >= MAX_AI_CUSTOM_QUESTIONS;

  const linkStyle = {
    fontWeight: 600,
    color: "var(--brand-400)",
    textDecoration: "none",
  } as const;

  const toggleService = (id: string) =>
    setEnabledServices((arr) =>
      arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id],
    );

  return (
    <>
    <SettingsLayout
      title={t("aiAgent.title")}
      description={t("aiAgent.description")}
      footer={
        <>
          <button
            style={btnSecondary}
            onClick={() => {
              setHydrated(false);
              qc.invalidateQueries({ queryKey: ["workspace-ai-config"] });
            }}
          >
            {t("common.cancel")}
          </button>
          <button
            style={btnPrimary}
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
          >
            {saveMutation.isPending ? t("common.saving") : t("common.save")}
          </button>
        </>
      }
    >
      <div className="flex flex-col" style={{ gap: 24, maxWidth: 960 }}>
      {/* STATUS */}
      <Card style={{ padding: 20 }}>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "var(--radius-modal)",
                background: active
                  ? "color-mix(in oklab, #10B981 18%, transparent)"
                  : "var(--bg-overlay)",
                color: active ? "#10B981" : "var(--text-muted)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Bot size={22} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>
                {active ? t("aiAgent.active") : t("aiAgent.paused")}
              </div>
              <div className="flex items-center gap-2" style={{ marginTop: 4 }}>
                <span
                  className="pulse-dot"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: "var(--radius-pill)",
                    background: active ? "#10B981" : "var(--text-muted)",
                    display: "inline-block",
                  }}
                />
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {active ? t("aiAgent.answeringLive") : t("aiAgent.waiting")}
                </span>
              </div>
            </div>
          </div>
          <SmallToggle value={active} onChange={setActive} />
        </div>

        <div
          style={{
            marginTop: 20,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(140px, 100%), 1fr))",
            gap: 12,
          }}
        >
          {stats.map((s) => (
            <div
              key={s.label}
              style={{
                padding: 12,
                borderRadius: "var(--radius-card)",
                background: "var(--bg-overlay)",
              }}
            >
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.label}</div>
              <div style={{ marginTop: 4, fontSize: 20, fontWeight: 600 }}>{s.value}</div>
            </div>
          ))}
        </div>
      </Card>

      <HintCallout>
        {t("aiAgent.faqCalloutBefore")}{" "}
        <Link to="/settings/knowledge" style={linkStyle}>
          {t("aiAgent.faqCalloutLink")}
        </Link>
        {t("aiAgent.faqCalloutAfter")}
      </HintCallout>

      {/* PERSONALIDADE */}
      <Section title={t("aiAgent.personality")}>
        <Card style={{ padding: 20 }}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={t("aiAgent.assistantName")}>
              <input
                style={input}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label={t("aiAgent.tone")}>
              <select
                style={input}
                value={tone}
                onChange={(e) => setTone(e.target.value as Tone)}
              >
                <option value="Formal">{t("aiAgent.toneFormal")}</option>
                <option value="Amigável">{t("aiAgent.toneFriendly")}</option>
                <option value="Casual">{t("aiAgent.toneCasual")}</option>
              </select>
            </Field>
          </div>
          <div style={{ marginTop: 12 }}>
            <Field label={t("aiAgent.extraInstructions")}>
              <textarea
                style={{
                  ...input,
                  height: 180,
                  padding: 12,
                  fontFamily: "var(--font-mono, ui-monospace, monospace)",
                  fontSize: 12,
                  lineHeight: 1.6,
                  resize: "vertical",
                }}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={t("aiAgent.extraPh")}
              />
          </Field>
          </div>
          <div className="flex justify-end" style={{ marginTop: 12 }}>
            <button
              style={btnSecondary}
              className="flex items-center gap-2"
              onClick={() => setTester(true)}
            >
              <Send size={14} /> Testar agente
            </button>
          </div>
        </Card>
      </Section>

      {/* COMPORTAMENTO DO AGENTE */}
      <Section title={t("aiAgent.behavior")}>
        <Card style={{ padding: 20 }}>
          <ToggleRow
            label={t("aiAgent.introduceByName")}
            value={introduceByName}
            onChange={setIntroduceByName}
          />
          <ToggleRow
            label={t("aiAgent.mentionBusiness")}
            value={mentionBusiness}
            onChange={setMentionBusiness}
          />
          <ToggleRow
            label={t("aiAgent.declareVirtual")}
            value={declareAsAi}
            onChange={setDeclareAsAi}
            hint={t("aiAgent.declareHint")}
          />
          <ToggleRow
            label={t("aiAgent.askPro")}
            value={multipleProfs}
            onChange={setMultipleProfs}
            hint={t("aiAgent.askProHint")}
          />
          <ToggleRow
            label={t("aiAgent.shareBusiness")}
            value={shareContactInfo}
            onChange={setShareContactInfo}
            hint={t("aiAgent.shareBusinessHint")}
          />
          <div
            style={{
              marginTop: 12,
              fontSize: 12,
              color: "var(--text-muted)",
              lineHeight: 1.5,
            }}
          >
            Preço e envio de fotos são configurados <strong>por serviço</strong>, em Serviços →
            editar — cada um tem sua própria regra.
          </div>
          <div className="grid gap-3 md:grid-cols-2" style={{ marginTop: 12 }}>
            <Field label={t("aiAgent.maxQuestions")}>
              <input
                style={input}
                type="number"
                min={1}
                max={5}
                value={maxQuestions}
                onChange={(e) =>
                  setMaxQuestions(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </Field>
          </div>
        </Card>
      </Section>

      {/* INFORMAÇÕES A COLETAR */}
      <Section title={t("aiAgent.collectTitle")}>
        <Card style={{ padding: 20 }}>
          <Field label={t("aiAgent.collectLabel")}>
            {visibleFieldKeys.length > 0 ? (
              <div>
                {visibleFieldKeys.map((key) => (
                  <ToggleRow
                    key={key}
                    label={FIELD_LABELS[key] ?? key}
                    value={requiredFields.includes(key)}
                    onChange={(v) => {
                      setRequiredFields((arr) =>
                        v ? [...arr, key] : arr.filter((f) => f !== key),
                      );
                      setRequiredFieldsTouched(true);
                    }}
                  />
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 400 }}>
                Nenhuma pergunta sugerida para o seu segmento. Use as perguntas personalizadas
                abaixo para pedir o que for específico do seu negócio.
              </p>
            )}
            {requiredFieldsTouched && (
              <button
                type="button"
                onClick={() => {
                  setRequiredFields(segmentDefaultFields);
                  setRequiredFieldsTouched(false);
                }}
                style={{ ...btnSecondary, height: 30, padding: "0 10px", fontSize: 12, marginTop: 8 }}
              >
                Restaurar padrão do segmento
              </button>
            )}
          </Field>

          <div style={{ marginTop: 16 }}>
            <Field label={t("aiAgent.customQuestions")}>
              <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8, fontWeight: 400 }}>
                {t("aiAgent.customQuestionsHint")}
              </p>
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  marginBottom: 8,
                  fontWeight: 400,
                }}
              >
                {t("aiAgent.customQuestionsCounter", {
                  current: customQuestions.length,
                  max: MAX_AI_CUSTOM_QUESTIONS,
                })}
              </div>
              <div
                className="flex flex-wrap gap-1"
                style={{
                  padding: 6,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-control)",
                  background: "var(--bg-surface)",
                  minHeight: 36,
                }}
              >
                {customQuestions.map((q) => (
                  <span
                    key={q}
                    className="inline-flex items-center gap-1"
                    style={{
                      padding: "2px 8px",
                      borderRadius: "var(--radius-pill)",
                      background: "var(--bg-overlay)",
                      fontSize: 12,
                    }}
                  >
                    {q}
                    <button
                      onClick={() => setCustomQuestions(customQuestions.filter((x) => x !== q))}
                      style={{
                        background: "transparent",
                        border: 0,
                        cursor: "pointer",
                        color: "var(--text-muted)",
                        display: "inline-flex",
                      }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <input
                  value={cqInput}
                  disabled={customQuestionsAtLimit}
                  onChange={(e) => setCqInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomQuestion();
                    }
                  }}
                  placeholder={t("aiAgent.customPh")}
                  style={{
                    flex: 1,
                    minWidth: 120,
                    border: 0,
                    outline: 0,
                    background: "transparent",
                    fontSize: 12,
                    color: "var(--text-primary)",
                  }}
                />
              </div>
              {customQuestionsAtLimit && (
                <p style={{ fontSize: 12, color: "var(--danger)", marginTop: 8 }}>
                  {t("aiAgent.customQuestionsLimit")}
                </p>
              )}
              <button
                type="button"
                onClick={addCustomQuestion}
                disabled={customQuestionsAtLimit}
                style={{
                  ...btnSecondary,
                  height: 30,
                  padding: "0 10px",
                  fontSize: 12,
                  marginTop: 8,
                  alignSelf: "flex-start",
                  opacity: customQuestionsAtLimit ? 0.5 : 1,
                  cursor: customQuestionsAtLimit ? "not-allowed" : "pointer",
                }}
              >
                + {t("common.add")}
              </button>
            </Field>
          </div>
        </Card>
      </Section>

      {/* FLUXO */}
      <Section title={t("aiAgent.flow")}>
        <Card style={{ padding: 20 }}>
          <FlowDiagram />
          <div style={{ marginTop: 16 }}>
            <ToggleRow
              label={t("aiAgent.handoffMode")}
              hint={t("aiAgent.handoffModeHint")}
              value={handoffMode === "collect"}
              onChange={(v) => setHandoffMode(v ? "collect" : "off")}
            />
          </div>
          <div className="grid gap-3 md:grid-cols-2" style={{ marginTop: 12 }}>
            <Field label={t("aiAgent.transferAfter")} hint={t("aiAgent.transferAfterHint")}>
              <input
                style={input}
                type="number"
                min={1}
                max={20}
                value={maxMessages}
                onChange={(e) => setMaxMessages(Number(e.target.value))}
              />
            </Field>
            <Field label={t("aiAgent.keywords")}>
              <div
                className="flex flex-wrap gap-1"
                style={{
                  padding: 6,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-control)",
                  background: "var(--bg-surface)",
                  minHeight: 36,
                }}
              >
                {keywords.map((k) => (
                  <span
                    key={k}
                    className="inline-flex items-center gap-1"
                    style={{
                      padding: "2px 8px",
                      borderRadius: "var(--radius-pill)",
                      background: "var(--bg-overlay)",
                      fontSize: 12,
                    }}
                  >
                    {k}
                    <button
                      onClick={() => setKeywords(keywords.filter((x) => x !== k))}
                      style={{
                        background: "transparent",
                        border: 0,
                        cursor: "pointer",
                        color: "var(--text-muted)",
                        display: "inline-flex",
                      }}
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                <input
                  value={kwInput}
                  onChange={(e) => setKwInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addKeyword();
                    }
                  }}
                  placeholder="adicionar…"
                  style={{
                    flex: 1,
                    minWidth: 80,
                    border: 0,
                    outline: 0,
                    background: "transparent",
                    fontSize: 12,
                    color: "var(--text-primary)",
                  }}
                />
              </div>
            </Field>
          </div>
        </Card>
      </Section>

      {/* RESGATE DE LEADS */}
      <Section title={t("aiAgent.followupTitle")}>
        <Card style={{ padding: 20 }}>
          <ToggleRow
            label={t("aiAgent.followupEnable")}
            value={followupEnabled}
            onChange={setFollowupEnabled}
            hint={t("aiAgent.followupHint")}
          />
          {followupEnabled && (
            <>
              <div className="grid gap-3 md:grid-cols-2" style={{ marginTop: 12 }}>
                <Field label={t("aiAgent.attempts")}>
                  <input
                    style={input}
                    type="number"
                    min={1}
                    max={5}
                    value={followupMaxAttempts}
                    onChange={(e) =>
                      setFollowupMaxAttempts(Math.min(5, Math.max(1, Number(e.target.value) || 1)))
                    }
                  />
                </Field>
                <Field label={t("aiAgent.silenceHours")}>
                  <input
                    style={input}
                    type="number"
                    min={1}
                    max={336}
                    value={followupGhostHours}
                    onChange={(e) =>
                      setFollowupGhostHours(Math.min(336, Math.max(1, Number(e.target.value) || 1)))
                    }
                  />
                </Field>
                <Field label={t("aiAgent.noShowHours")}>
                  <input
                    style={input}
                    type="number"
                    min={1}
                    max={336}
                    value={followupNoShowHours}
                    onChange={(e) =>
                      setFollowupNoShowHours(Math.min(336, Math.max(1, Number(e.target.value) || 1)))
                    }
                  />
                </Field>
              </div>
              <div style={{ marginTop: 8 }}>
                <ToggleRow
                  label={t("aiAgent.rescueGhost")}
                  value={followupOnGhost}
                  onChange={setFollowupOnGhost}
                />
                <ToggleRow
                  label={t("aiAgent.rescueNoShow")}
                  value={followupOnNoShow}
                  onChange={setFollowupOnNoShow}
                />
                <ToggleRow
                  label={t("aiAgent.onlyAiHours")}
                  value={followupRespectAiHours}
                  onChange={setFollowupRespectAiHours}
                  hint={t("aiAgent.onlyAiHoursHint")}
                />
              </div>
              {/* Qualificação do lead: a IA usa estes critérios só para
                  SUGERIR ao vendedor — quem decide é ele, na conversa. */}
              <div style={{ marginTop: 16 }}>
                <Field
                  label={t("aiAgent.leadQualifiedCriteria")}
                  hint={t("aiAgent.leadCriteriaHint")}
                >
                  <textarea
                    style={{ ...input, height: 70, padding: 10, resize: "vertical" }}
                    value={qualifiedCriteria}
                    maxLength={1000}
                    placeholder={t("aiAgent.leadQualifiedPlaceholder")}
                    onChange={(e) => setQualifiedCriteria(e.target.value)}
                  />
                </Field>
              </div>
              <div style={{ marginTop: 12 }}>
                <Field label={t("aiAgent.leadDisqualifiedCriteria")}>
                  <textarea
                    style={{ ...input, height: 70, padding: 10, resize: "vertical" }}
                    value={disqualifiedCriteria}
                    maxLength={1000}
                    placeholder={t("aiAgent.leadDisqualifiedPlaceholder")}
                    onChange={(e) => setDisqualifiedCriteria(e.target.value)}
                  />
                </Field>
              </div>
              <div
                style={{
                  marginTop: 12,
                  fontSize: 12,
                  color: "var(--text-muted)",
                  lineHeight: 1.5,
                }}
              >
                A IA aumenta o tom a cada tentativa (lembrete leve → reforço de valor → última
                chamada) e para na hora em que o lead responde. No WhatsApp Oficial, Instagram e
                Facebook o resgate respeita a janela de 24h da Meta.
              </div>
              {followupStatsQ.data?.stats && (
                <div
                  className="flex flex-wrap"
                  style={{ marginTop: 16, gap: 8 }}
                >
                  {(
                    [
                      { label: t("aiAgent.recovered"), value: followupStatsQ.data.stats.won },
                      { label: t("aiAgent.inProgress"), value: followupStatsQ.data.stats.active },
                      { label: t("aiAgent.exhausted"), value: followupStatsQ.data.stats.exhausted },
                      { label: t("aiAgent.stopped"), value: followupStatsQ.data.stats.stopped },
                    ] as const
                  ).map((s) => (
                    <div
                      key={s.label}
                      style={{
                        flex: "1 1 120px",
                        padding: "10px 12px",
                        borderRadius: "var(--radius-control)",
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)" }}>
                        {s.value}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </Card>
      </Section>

      {/* AGENDAMENTO */}
      <Section title={t("aiAgent.autoBook")}>
        <Card style={{ padding: 20 }}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <div style={{ fontSize: 14, fontWeight: 500 }}>
                Agente pode agendar horários automaticamente
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                A IA consultará a agenda e confirmará horários com o cliente.
              </div>
            </div>
            <SmallToggle value={autoSchedule} onChange={setAutoSchedule} />
          </div>

          {autoSchedule && (
            <>
              <div style={{ marginTop: 16 }}>
                <Field label={t("aiAgent.bookInstruction")}>
                  <textarea
                    style={{ ...input, height: 80, padding: 10, resize: "vertical" }}
                    value={scheduleInstr}
                    onChange={(e) => setScheduleInstr(e.target.value)}
                  />
                </Field>
              </div>
              <div style={{ marginTop: 12 }}>
                <Field label={t("aiAgent.minLeadHours")}>
                  <input
                    style={input}
                    type="number"
                    min={0}
                    max={720}
                    value={minAdvanceHours}
                    onChange={(e) =>
                      setMinAdvanceHours(Math.max(0, Number(e.target.value) || 0))
                    }
                  />
                </Field>
              </div>
              <div style={{ marginTop: 12 }}>
                <ToggleRow
                  label={t("aiAgent.canReschedule")}
                  value={canReschedule}
                  onChange={setCanReschedule}
                />
                <ToggleRow
                  label={t("aiAgent.canCancel")}
                  value={canCancel}
                  onChange={setCanCancel}
                />
              </div>
              <div style={{ marginTop: 16 }}>
                <Field label={t("aiAgent.bookableServices")}>
                  {servicesQ.isLoading ? (
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Carregando serviços…
                    </div>
                  ) : (servicesQ.data ?? []).length === 0 ? (
                    <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      Nenhum serviço cadastrado ainda. Cadastre em “Serviços”.
                    </div>
                  ) : (
                    <div className="grid gap-2 md:grid-cols-2">
                      {(servicesQ.data ?? []).map((s) => {
                        const checked = enabledServices.includes(s.id);
                        return (
                          <label
                            key={s.id}
                            className="flex items-center gap-2"
                            style={{
                              padding: "8px 10px",
                              border: "1px solid var(--border)",
                              borderRadius: "var(--radius-control)",
                              fontSize: 13,
                              cursor: "pointer",
                              background: checked
                                ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
                                : "transparent",
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleService(s.id)}
                            />
                            {s.name}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </Field>
              </div>
            </>
          )}
        </Card>
      </Section>

      {/* HORÁRIO IA */}
      <Section title={t("aiAgent.aiHours")}>
        <Card style={{ padding: 20 }}>
          <label
            className="flex items-center gap-2"
            style={{ fontSize: 13, fontWeight: 500, marginBottom: 12 }}
          >
            <input
              type="checkbox"
              checked={alwaysOpen}
              onChange={(e) => toggleAlwaysOpen(e.target.checked)}
            />
            Atender 24 horas, 7 dias por semana
          </label>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "100px 1fr 1fr",
              gap: 8,
              alignItems: "center",
            }}
          >
            {DAYS.map((d) => {
              const h = hours[d.key] ?? DEFAULT_HOURS[d.key];
              return (
                <React.Fragment key={d.key}>
                  <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={h.enabled}
                      disabled={alwaysOpen}
                      onChange={(e) =>
                        setHours({
                          ...hours,
                          [d.key]: { ...h, enabled: e.target.checked },
                        })
                      }
                    />
                    {t(d.labelKey)}
                  </label>
                  <TimeSelect
                    value={h.start}
                    disabled={!h.enabled || alwaysOpen}
                    onChange={(v) => setHours({ ...hours, [d.key]: { ...h, start: v } })}
                    style={{ ...input, height: 32 }}
                  />
                  <TimeSelect
                    value={h.end}
                    disabled={!h.enabled || alwaysOpen}
                    onChange={(v) => setHours({ ...hours, [d.key]: { ...h, end: v } })}
                    style={{ ...input, height: 32 }}
                  />
                </React.Fragment>
              );
            })}
          </div>

          <div style={{ marginTop: 16 }}>
            <Field label={t("workspace.timezone")}>
              <select
                style={input}
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
              >
                {BUSINESS_TIMEZONES.map((z) => (
                  <option key={z.id} value={z.id}>
                    {t(z.labelKey)}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div style={{ marginTop: 16 }}>
            <label className="flex items-center gap-2" style={{ fontSize: 13, marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={offHoursEnabled}
                onChange={(e) => setOffHoursEnabled(e.target.checked)}
              />
              Enviar mensagem fora do horário
            </label>
            <Field label={t("aiAgent.awayMessage")}>
              <textarea
                style={{ ...input, height: 80, padding: 10, resize: "vertical" }}
                value={offHoursMsg}
                disabled={!offHoursEnabled}
                onChange={(e) => setOffHoursMsg(e.target.value)}
              />
            </Field>
          </div>
        </Card>
      </Section>

      </div>
    </SettingsLayout>
    {tester && (
      <TesterModal
        name={name}
        aiRespondFn={aiRespondFn}
        onClose={() => setTester(false)}
      />
    )}
    </>
  );
}

function FlowDiagram() {
  const node: React.CSSProperties = {
    padding: "10px 14px",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-card)",
    background: "var(--bg-overlay)",
    fontSize: 12,
    fontWeight: 500,
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    whiteSpace: "nowrap",
  };
  return (
    <div className="flex items-center flex-wrap" style={{ gap: 8 }}>
      <div style={node}>
        <UserCircle size={14} /> Cliente envia mensagem
      </div>
      <ArrowRight size={14} style={{ color: "var(--text-muted)" }} />
      <div
        style={{
          ...node,
          background: "color-mix(in oklab, var(--brand-400) 12%, transparent)",
          borderColor: "var(--brand-400)",
          color: "var(--brand-400)",
        }}
      >
        <Bot size={14} /> IA responde
      </div>
      <ArrowRight size={14} style={{ color: "var(--text-muted)" }} />
      <div className="flex flex-col" style={{ gap: 6 }}>
        <div
          style={{
            ...node,
            color: "#10B981",
            borderColor: "color-mix(in oklab, #10B981 40%, var(--border))",
          }}
        >
          <CheckCircle2 size={14} /> Resolvido
        </div>
        <div
          style={{
            ...node,
            color: "#F59E0B",
            borderColor: "color-mix(in oklab, #F59E0B 40%, var(--border))",
          }}
        >
          <UserCircle size={14} /> Transferir para humano
        </div>
      </div>
    </div>
  );
}

type Msg = { role: "user" | "bot"; text: string };

function TesterModal({
  name,
  aiRespondFn,
  onClose,
}: {
  name: string;
  aiRespondFn: ReturnType<typeof useServerFn<typeof aiRespond>>;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [messages, setMessages] = React.useState<Msg[]>([
    { role: "bot", text: `Olá! Sou ${name}. Como posso te ajudar hoje?` },
  ]);
  const [input, setInput] = React.useState("");
  const [sending, setSending] = React.useState(false);

  const send = async () => {
    const v = input.trim();
    if (!v || sending) return;
    setMessages((m) => [...m, { role: "user", text: v }]);
    setInput("");
    setSending(true);
    try {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error(t("common.sessionExpired"));
      const history = messages.map((m) => ({
        role: m.role === "user" ? ("user" as const) : ("assistant" as const),
        content: m.text,
      }));
      const res = await aiRespondFn({
        data: {
          workspace_owner_id: u.user.id,
          message: v,
          conversation_history: history,
          preview: true,
        },
      });
      let text = "";
      if (res.action === "send_message") text = res.response;
      else if (res.action === "send_out_of_hours") text = res.response;
      else if (res.action === "transfer_to_human") text = res.response;
      else if (res.action === "skip") text = `(Pulado: ${res.reason})`;
      else if (res.action === "error") text = `(Erro: ${res.error})`;
      setMessages((m) => [...m, { role: "bot", text }]);
    } catch (e) {
      setMessages((m) => [
        ...m,
        { role: "bot", text: `(Erro: ${e instanceof Error ? e.message : String(e)})` },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 50,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg-surface)",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius-modal)",
          width: "100%",
          maxWidth: 460,
          height: 560,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          className="flex items-center justify-between"
          style={{ padding: 14, borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-2">
            <Bot size={16} style={{ color: "var(--brand-400)" }} />
            <span style={{ fontSize: 14, fontWeight: 600 }}>Testar {name}</span>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: 0,
              color: "var(--text-muted)",
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>
        <div
          className="flex-1 overflow-y-auto"
          style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}
        >
          {messages.map((m, i) => (
            <div
              key={i}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "75%",
                padding: "8px 12px",
                fontSize: 13,
                borderRadius:
                  m.role === "user" ? "12px 2px 12px 12px" : "2px 12px 12px 12px",
                background: m.role === "user" ? "var(--brand-400)" : "var(--bg-overlay)",
                color: m.role === "user" ? "#fff" : "var(--text-primary)",
                whiteSpace: "pre-wrap",
              }}
            >
              {m.text}
            </div>
          ))}
          {sending && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>digitando…</div>
          )}
        </div>
        <div
          className="flex items-center gap-2"
          style={{ padding: 12, borderTop: "1px solid var(--border)" }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={t("aiAgent.typeMessage")}
            style={{ ...inputBase, flex: 1 }}
            disabled={sending}
          />
          <button style={btnPrimary} onClick={send} disabled={sending}>
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

const inputBase: React.CSSProperties = {
  height: 36,
  padding: "0 10px",
  borderRadius: "var(--radius-control)",
  border: "1px solid var(--border)",
  background: "var(--bg-surface)",
  color: "var(--text-primary)",
  fontSize: 13,
  outline: "none",
  width: "100%",
};
const input = inputBase;
const btnPrimary: React.CSSProperties = {
  height: 36,
  padding: "0 14px",
  borderRadius: "var(--radius-control)",
  background: "var(--brand-400)",
  color: "#fff",
  fontSize: 13,
  fontWeight: 500,
  border: 0,
  cursor: "pointer",
};
const btnSecondary: React.CSSProperties = {
  ...btnPrimary,
  background: "transparent",
  color: "var(--text-primary)",
  border: "1px solid var(--border)",
};


function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <h2
        style={{
          fontSize: 13,
          fontWeight: 600,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: "var(--text-muted)",
        }}
      >
        {title}
      </h2>
      {children}
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col" style={{ gap: 6 }}>
      <span style={{ fontSize: 12, fontWeight: 500 }}>{label}</span>
      {children}
      {hint && <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{hint}</span>}
    </label>
  );
}

function BigToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      style={{
        width: 64,
        height: 34,
        borderRadius: "var(--radius-pill)",
        border: 0,
        background: value ? "#10B981" : "var(--border)",
        position: "relative",
        cursor: "pointer",
        transition: "background 0.2s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: value ? 33 : 3,
          width: 28,
          height: 28,
          borderRadius: "var(--radius-pill)",
          background: "#fff",
          transition: "left 0.2s",
          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
        }}
      />
    </button>
  );
}

