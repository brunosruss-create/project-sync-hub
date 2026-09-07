import * as React from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Building2,
  Calendar,
  Check,
  Columns3,
  Loader2,
  MessageSquare,
  Plug,
  Share2,
  Users,
} from "lucide-react";
import { BrandLockup } from "@/components/brand-mark";
import { Card } from "@/components/ui/card";
import { TimeSelect } from "@/components/time-select";
import { ToggleRow } from "@/components/toggle-row";
import { HintCallout } from "@/components/field-hint";
import { useViaCep } from "@/hooks/use-viacep";
import { supabase } from "@/integrations/supabase/client";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import {
  completeOnboarding,
  getWorkspaceAiConfig,
  getWorkspaceProfile,
  listActiveSegments,
  updateWorkspaceAiConfig,
  updateWorkspaceProfile,
  updateWorkspaceSegmentWithDefaults,
  type BusinessHours,
} from "@/lib/onboarding.functions";
import { createTeamMember } from "@/lib/team.functions";
import { getInstance } from "@/lib/evolution.functions";
import { listZernioAccounts } from "@/lib/zernio.functions";
import { PRESET_COLORS, formatCurrencyBRL } from "@/features/services/data";
import {
  ONBOARDING_STEPS,
  ONBOARDING_STEP_IDS,
  adjacentStepIndex,
  clampOnboardingToWhatsApp,
  readStoredStepIndex,
  stepIndex,
  stepVisible,
  writeStoredStepIndex,
  type OnboardingStepId,
} from "@/features/onboarding/onboarding-steps";
import {
  BUSINESS_DAY_ROWS,
  TIMEZONE_OPTIONS,
  alwaysOpenAiHours,
  copyBusinessHoursToAi,
  defaultAiHours,
  defaultBusinessHours,
  isAlwaysOpenAi,
  mergeAiHours,
  mergeBusinessHours,
  type AiWorkingHours,
} from "@/features/onboarding/onboarding-hours";
import { StepFrame, Field } from "@/features/onboarding/step-frame";
import { WhatsAppOnboardingPanel } from "@/features/onboarding/whatsapp-onboarding-panel";
import { WhatsAppAvisosPanel } from "@/features/onboarding/whatsapp-avisos-panel";
import { SocialChannelOnboardingPanel } from "@/features/onboarding/social-channel-onboarding-panel";
import { useWorkspacePlan } from "@/hooks/use-workspace-plan";
import {
  buttonGhost,
  buttonPrimary,
  buttonSecondary,
  inputStyle,
  textareaStyle,
} from "@/features/onboarding/onboarding-styles";

const TONES = ["Formal", "Amigável", "Casual"] as const;

type SegmentRow = {
  id: string;
  name: string;
  description?: string | null;
};

type ServiceRow = { id: string; name: string; duration_minutes: number; price_cents: number };

export function OnboardingWizard({ reviewMode }: { reviewMode: boolean }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { workspaceOwnerId } = useWorkspaceOwnerId();

  const listSegmentsFn = useServerFn(listActiveSegments);
  const getProfileFn = useServerFn(getWorkspaceProfile);
  const getAiFn = useServerFn(getWorkspaceAiConfig);
  const updateProfileFn = useServerFn(updateWorkspaceProfile);
  const updateSegmentFn = useServerFn(updateWorkspaceSegmentWithDefaults);
  const updateAiFn = useServerFn(updateWorkspaceAiConfig);
  const completeFn = useServerFn(completeOnboarding);
  const inviteFn = useServerFn(createTeamMember);
  const fetchZernio = useServerFn(listZernioAccounts);
  const fetchInstance = useServerFn(getInstance);

  const [step, setStep] = React.useState(0);
  const [stepReady, setStepReady] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [hydrated, setHydrated] = React.useState(false);

  const [businessName, setBusinessName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [segmentId, setSegmentId] = React.useState("");
  const [appliedSegmentId, setAppliedSegmentId] = React.useState<string | null>(null);

  const [hours, setHours] = React.useState<BusinessHours>(() => defaultBusinessHours());
  const [timezone, setTimezone] = React.useState("America/Sao_Paulo");

  const viaCep = useViaCep();
  const [cep, setCep] = React.useState("");
  const [street, setStreet] = React.useState("");
  const [number, setNumber] = React.useState("");
  const [neighborhood, setNeighborhood] = React.useState("");
  const [city, setCity] = React.useState("");
  const [stateUf, setStateUf] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [site, setSite] = React.useState("");
  const [welcomeEnabled, setWelcomeEnabled] = React.useState(false);
  const [welcome, setWelcome] = React.useState(
    "Olá! Bem-vindo(a). Em instantes um atendente irá responder.",
  );

  const [aiEnabled, setAiEnabled] = React.useState(true);
  const [aiName, setAiName] = React.useState("Sofia");
  const [aiTone, setAiTone] = React.useState<(typeof TONES)[number]>("Amigável");
  const [aiPrompt, setAiPrompt] = React.useState("");
  const [introduceByName, setIntroduceByName] = React.useState(true);
  const [mentionBusiness, setMentionBusiness] = React.useState(true);

  const [aiHours, setAiHours] = React.useState<AiWorkingHours>(() => defaultAiHours());
  const [aiAlwaysOpen, setAiAlwaysOpen] = React.useState(false);
  const hoursBeforeAlways = React.useRef<AiWorkingHours | null>(null);
  const [offHoursEnabled, setOffHoursEnabled] = React.useState(false);
  const [offHoursMsg, setOffHoursMsg] = React.useState(
    "No momento estamos fora do horário de atendimento. Retornaremos em breve.",
  );

  const [maxMessages, setMaxMessages] = React.useState(5);
  const [keywords, setKeywords] = React.useState<string[]>(["humano", "atendente", "reclamação"]);
  const [kwInput, setKwInput] = React.useState("");

  const [autoSchedule, setAutoSchedule] = React.useState(false);
  const [minAdvance, setMinAdvance] = React.useState(2);
  const [canReschedule, setCanReschedule] = React.useState(false);
  const [canCancel, setCanCancel] = React.useState(false);
  const [enabledServiceIds, setEnabledServiceIds] = React.useState<string[]>([]);

  const [followupEnabled, setFollowupEnabled] = React.useState(false);
  const [followupMaxAttempts, setFollowupMaxAttempts] = React.useState(3);
  const [followupGhostHours, setFollowupGhostHours] = React.useState(4);
  const [followupNoShowHours, setFollowupNoShowHours] = React.useState(4);
  const [followupOnGhost, setFollowupOnGhost] = React.useState(true);
  const [followupOnNoShow, setFollowupOnNoShow] = React.useState(true);
  const [followupRespectAiHours, setFollowupRespectAiHours] = React.useState(true);

  const [newServiceName, setNewServiceName] = React.useState("");
  const [inviteName, setInviteName] = React.useState("");
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [invitePassword, setInvitePassword] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<"agent" | "manager">("agent");

  React.useEffect(() => {
    setStep(readStoredStepIndex());
    setStepReady(true);
  }, []);
  React.useEffect(() => {
    if (!stepReady) return;
    writeStoredStepIndex(step);
  }, [step, stepReady]);

  const segmentsQ = useQuery({
    queryKey: ["active-segments"],
    queryFn: () => listSegmentsFn(),
  });
  const profileQ = useQuery({
    queryKey: ["workspace-profile"],
    queryFn: () => getProfileFn(),
  });
  const aiQ = useQuery({
    queryKey: ["workspace-ai-config"],
    queryFn: () => getAiFn(),
  });
  const servicesQ = useQuery({
    queryKey: ["onboarding-services"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select("id,name,duration_minutes,price_cents")
        .order("name");
      if (error) throw new Error(error.message);
      return (data ?? []) as ServiceRow[];
    },
  });
  const zernioQ = useQuery({
    queryKey: ["zernio-accounts"],
    queryFn: () => fetchZernio({ data: undefined as never }),
  });
  const instanceQ = useQuery({
    queryKey: ["whatsapp-instance"],
    queryFn: () => fetchInstance({ data: undefined as never }),
    refetchOnWindowFocus: false,
  });
  const { caps, isLoading: planLoading } = useWorkspacePlan();
  const officialWhatsAppConnected = (zernioQ.data?.accounts ?? []).some(
    (a: { platform?: string; status?: string }) =>
      a.platform === "whatsapp" && a.status === "connected",
  );
  const qrWhatsAppConnected = (instanceQ.data?.instance?.status as string) === "connected";
  const whatsappConnected = officialWhatsAppConnected || qrWhatsAppConnected;
  const inboxSocial = Boolean(caps.chat_instagram);
  const stepCtx = { officialWhatsAppConnected, inboxSocial };

  React.useEffect(() => {
    if (hydrated) return;
    const p = profileQ.data;
    const ai = aiQ.data?.config;
    if (profileQ.isLoading || aiQ.isLoading) return;
    if (p) {
      setBusinessName(p.business_name || "");
      setDescription((p as { business_description?: string }).business_description || "");
      setSegmentId(p.segment_id ?? "");
      setAppliedSegmentId(p.segment_id ?? null);
      setHours(mergeBusinessHours(p.business_hours, defaultBusinessHours()));
      setTimezone(p.business_timezone || "America/Sao_Paulo");
      setCep(viaCep.formatCep(p.business_cep ?? ""));
      setStreet(p.business_street || p.business_address || "");
      setNumber(p.business_address_number ?? "");
      setNeighborhood(p.business_neighborhood ?? "");
      setCity(p.business_city ?? "");
      setStateUf(p.business_state ?? "");
      setPhone(p.business_phone ?? "");
      setSite(p.business_website ?? "");
      setWelcomeEnabled(p.welcome_message_enabled ?? false);
      if (p.welcome_message) setWelcome(p.welcome_message);
    }
    if (ai) {
      setAiEnabled(!!ai.ai_enabled);
      setAiName(ai.ai_assistant_name ?? "Sofia");
      setAiTone(((ai.ai_tone as (typeof TONES)[number]) ?? "Amigável") as (typeof TONES)[number]);
      setAiPrompt(ai.ai_custom_prompt ?? "");
      const anyAi = ai as Record<string, unknown>;
      setIntroduceByName((anyAi.ai_introduce_by_name as boolean | undefined) ?? true);
      setMentionBusiness((anyAi.ai_mention_business_name as boolean | undefined) ?? true);
      const mergedAi = mergeAiHours(ai.ai_working_hours as AiWorkingHours | null, defaultAiHours());
      setAiHours(mergedAi);
      setAiAlwaysOpen(isAlwaysOpenAi(mergedAi));
      setOffHoursEnabled(ai.ai_out_of_hours_enabled ?? false);
      if (ai.ai_out_of_hours_message) setOffHoursMsg(ai.ai_out_of_hours_message);
      setMaxMessages(ai.ai_transfer_after_messages ?? 5);
      if (Array.isArray(ai.ai_transfer_keywords)) {
        setKeywords(ai.ai_transfer_keywords as string[]);
      }
      setAutoSchedule(!!ai.ai_schedule_enabled);
      setMinAdvance((anyAi.ai_min_advance_hours as number | undefined) ?? 2);
      setCanReschedule((anyAi.ai_can_reschedule as boolean | undefined) ?? false);
      setCanCancel((anyAi.ai_can_cancel as boolean | undefined) ?? false);
      if (Array.isArray(anyAi.ai_enabled_service_ids)) {
        setEnabledServiceIds(anyAi.ai_enabled_service_ids as string[]);
      }
      setFollowupEnabled((anyAi.followup_enabled as boolean | undefined) ?? false);
      setFollowupMaxAttempts((anyAi.followup_max_attempts as number | undefined) ?? 3);
      setFollowupGhostHours((anyAi.followup_ghost_hours as number | undefined) ?? 4);
      setFollowupNoShowHours((anyAi.followup_no_show_hours as number | undefined) ?? 4);
      setFollowupOnGhost((anyAi.followup_on_ghost as boolean | undefined) ?? true);
      setFollowupOnNoShow((anyAi.followup_on_no_show as boolean | undefined) ?? true);
      setFollowupRespectAiHours((anyAi.followup_respect_ai_hours as boolean | undefined) ?? true);
    }
    setHydrated(true);
  }, [profileQ.data, aiQ.data, profileQ.isLoading, aiQ.isLoading, hydrated]);

  const segments = (segmentsQ.data?.segments ?? []) as SegmentRow[];
  const selectedSegment = segments.find((s) => s.id === segmentId);
  const services = servicesQ.data ?? [];
  const currentId = ONBOARDING_STEP_IDS[step];
  const current = ONBOARDING_STEPS[step];
  const visibleSteps = ONBOARDING_STEPS.filter((s) => stepVisible(s.id, stepCtx));
  const visibleIndex = Math.max(0, visibleSteps.findIndex((s) => s.id === currentId));

  React.useEffect(() => {
    if (zernioQ.isLoading || instanceQ.isLoading || planLoading) return;
    const clamped = clampOnboardingToWhatsApp({
      step,
      reviewMode,
      whatsappConnected,
    });
    if (clamped !== step) {
      setStep(clamped);
      return;
    }
    const ctx = { officialWhatsAppConnected, inboxSocial };
    if (stepVisible(currentId, ctx)) return;
    const next = adjacentStepIndex(step, 1, ctx);
    if (next !== step) {
      setStep(next);
      return;
    }
    const prev = adjacentStepIndex(step, -1, ctx);
    if (prev !== step) setStep(prev);
  }, [
    zernioQ.isLoading,
    instanceQ.isLoading,
    planLoading,
    currentId,
    officialWhatsAppConnected,
    inboxSocial,
    step,
    reviewMode,
    whatsappConnected,
  ]);

  const go = (next: number) => {
    setStep(Math.min(Math.max(next, 0), ONBOARDING_STEP_IDS.length - 1));
  };

  const handleCepChange = (v: string) => {
    setCep(viaCep.formatCep(v));
    const digits = v.replace(/\D/g, "");
    if (digits.length !== 8) return;
    void viaCep.lookup(digits).then((r) => {
      if (!r) return;
      if (r.street) setStreet(r.street);
      if (r.neighborhood) setNeighborhood(r.neighborhood);
      if (r.city) setCity(r.city);
      if (r.stateUf) setStateUf(r.stateUf);
    });
  };

  const persistIdentity = async (applyDefaults: boolean) => {
    const name = businessName.trim();
    if (!name) throw new Error("Informe o nome do negócio");
    if (!segmentId) throw new Error("Selecione o segmento");
    if (applyDefaults) {
      await updateSegmentFn({ data: { business_name: name, segment_id: segmentId } });
    }
    await updateProfileFn({
      data: { business_name: name, segment_id: segmentId },
    });
    setAppliedSegmentId(segmentId);
  };

  const persistHoursAndContact = async () => {
    const name = businessName.trim();
    if (!name || !segmentId) throw new Error("Volte e complete o nome e o segmento");
    await updateProfileFn({
      data: {
        business_name: name,
        segment_id: segmentId,
        business_hours: hours,
        business_timezone: timezone,
        welcome_message: welcome,
        welcome_message_enabled: welcomeEnabled,
        business_cep: cep.trim(),
        business_street: street.trim(),
        business_address_number: number.trim(),
        business_neighborhood: neighborhood.trim(),
        business_city: city.trim(),
        business_state: stateUf.trim().toUpperCase(),
        business_address: [street.trim(), number.trim(), neighborhood.trim(), city.trim(), stateUf.trim()]
          .filter(Boolean)
          .join(", "),
        business_phone: phone.trim(),
        business_website: site.trim(),
      },
    });
  };

  const persistAi = async () => {
    await updateAiFn({
      data: {
        ai_enabled: aiEnabled,
        ai_assistant_name: aiName.trim() || "Sofia",
        ai_tone: aiTone,
        ai_custom_prompt: aiPrompt.trim() || null,
        ai_introduce_by_name: introduceByName,
        ai_mention_business_name: mentionBusiness,
        ai_working_hours: aiHours,
        ai_out_of_hours_enabled: offHoursEnabled,
        ai_out_of_hours_message: offHoursMsg,
        ai_timezone: timezone,
        ai_transfer_keywords: keywords,
        ai_transfer_after_messages: maxMessages,
        ai_schedule_enabled: autoSchedule,
        ai_min_advance_hours: minAdvance,
        ai_can_reschedule: canReschedule,
        ai_can_cancel: canCancel,
        ai_enabled_service_ids: enabledServiceIds,
        followup_enabled: followupEnabled,
        followup_max_attempts: followupMaxAttempts,
        followup_ghost_hours: followupGhostHours,
        followup_no_show_hours: followupNoShowHours,
        followup_on_ghost: followupOnGhost,
        followup_on_no_show: followupOnNoShow,
        followup_respect_ai_hours: followupRespectAiHours,
      },
    });
  };

  const saveCurrent = async (id: OnboardingStepId) => {
    if (id === "identity") {
      // Defaults da IA só na primeira escolha de segmento. Trocar no meio
      // do guia não apaga nome/tom/palavras que a pessoa já ajustou.
      await persistIdentity(!appliedSegmentId);
    } else if (id === "business_hours" || id === "contact") {
      await persistHoursAndContact();
    } else if (
      id === "ai_personality" ||
      id === "ai_hours" ||
      id === "ai_transfer" ||
      id === "scheduling" ||
      id === "ai_followup"
    ) {
      await persistAi();
    }
  };

  const handleNext = async () => {
    if (currentId === "whatsapp" && !whatsappConnected) {
      toast.error("Conecte o WhatsApp para continuar — oficial ou QR.");
      return;
    }
    setBusy(true);
    try {
      await saveCurrent(currentId);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["workspace-profile"] }),
        qc.invalidateQueries({ queryKey: ["workspace-ai-config"] }),
      ]);
      go(adjacentStepIndex(step, 1, stepCtx));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar este passo");
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    if (!current.optional) return;
    setBusy(true);
    try {
      await saveCurrent(currentId);
      go(adjacentStepIndex(step, 1, stepCtx));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível avançar");
    } finally {
      setBusy(false);
    }
  };

  const finish = useMutation({
    mutationFn: async () => {
      const name = businessName.trim();
      if (!name || !segmentId) throw new Error("Nome e segmento são obrigatórios");
      await persistHoursAndContact();
      await persistAi();
      await completeFn({
        data: {
          business_name: name,
          business_description: description.trim() || undefined,
          segment_id: segmentId,
          apply_segment_defaults: false,
        },
      });
    },
    onSuccess: async () => {
      writeStoredStepIndex(0);
      await qc.invalidateQueries({ queryKey: ["onboarding-status"] });
      toast.success("Guia concluído. Bem-vindo ao chatzen.");
      navigate({ to: "/conversations-chat" });
    },
    onError: (e: unknown) =>
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir o guia"),
  });

  const addCustomService = async () => {
    const name = newServiceName.trim();
    if (!name) return;
    if (!workspaceOwnerId) {
      toast.error("Carregando sua conta… tente de novo em instantes.");
      return;
    }
    const { error } = await supabase.from("services").insert({
      owner_user_id: workspaceOwnerId,
      name,
      description: "",
      duration_minutes: 60,
      price_cents: 0,
      emoji: "🔧",
      color: PRESET_COLORS[services.length % PRESET_COLORS.length],
      status: "active",
    });
    if (error) toast.error(error.message);
    else {
      setNewServiceName("");
      qc.invalidateQueries({ queryKey: ["onboarding-services"] });
    }
  };

  const invite = useMutation({
    mutationFn: () =>
      inviteFn({
        data: {
          email: inviteEmail.trim(),
          password: invitePassword,
          full_name: inviteName.trim(),
          role: inviteRole,
        },
      }),
    onSuccess: () => {
      toast.success("Pessoa convidada. Ela já pode entrar com esse e-mail e senha.");
      setInviteName("");
      setInviteEmail("");
      setInvitePassword("");
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : "Falha ao convidar"),
  });

  const addKeyword = () => {
    const v = kwInput.trim();
    if (!v) return;
    if (!keywords.includes(v)) setKeywords([...keywords, v]);
    setKwInput("");
  };

  const progress = ((visibleIndex + 1) / Math.max(visibleSteps.length, 1)) * 100;

  return (
    <div
      className="flex h-dvh max-h-dvh flex-col overflow-hidden"
      style={{ background: "var(--bg-base)", color: "var(--text-primary)" }}
    >
      <header
        className="flex items-center justify-between gap-3"
        style={{
          padding: "14px 20px",
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-surface)",
        }}
      >
        <BrandLockup markSize={22} wordHeight={14} />
        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {reviewMode ? "Revisão do guia" : "Configuração inicial"} · {visibleIndex + 1} de{" "}
          {visibleSteps.length}
        </div>
        {reviewMode && (
          <button type="button" style={buttonGhost} onClick={() => navigate({ to: "/dashboard" })}>
            Voltar ao sistema
          </button>
        )}
      </header>

      <div style={{ height: 3, background: "var(--bg-overlay)" }}>
        <div
          style={{
            height: "100%",
            width: `${progress}%`,
            background: "var(--brand-400)",
            transition: "width 0.25s ease",
          }}
        />
      </div>

      <div className="flex-1 flex min-h-0">
        <nav
          className="hidden md:flex flex-col overflow-y-auto"
          style={{
            width: 220,
            flexShrink: 0,
            padding: "16px 10px",
            borderRight: "1px solid var(--border)",
            background: "var(--bg-surface)",
          }}
        >
          {visibleSteps.map((s, i) => {
            const realIndex = stepIndex(s.id);
            const done = realIndex < step;
            const active = s.id === currentId;
            const clickable = realIndex <= step || reviewMode;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (clickable) go(realIndex);
                }}
                className="flex items-center text-left"
                style={{
                  gap: 8,
                  padding: "7px 8px",
                  borderRadius: "var(--radius-control)",
                  border: 0,
                  background: active ? "color-mix(in oklab, var(--brand-400) 12%, transparent)" : "transparent",
                  color: active ? "var(--text-primary)" : "var(--text-muted)",
                  cursor: clickable ? "pointer" : "default",
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                }}
              >
                <span
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid var(--border)",
                    background: done || active ? "var(--brand-400)" : "transparent",
                    color: done || active ? "#fff" : "var(--text-muted)",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 10,
                    flexShrink: 0,
                  }}
                >
                  {done ? <Check size={10} /> : i + 1}
                </span>
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </nav>

        <main className="min-h-0 flex-1 overflow-y-auto" style={{ padding: "28px 20px 32px" }}>
          <div style={{ maxWidth: 680, margin: "0 auto" }}>
            <StepFrame step={current}>
              {currentId === "welcome" && <WelcomeBody reviewMode={reviewMode} />}
              {currentId === "identity" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <Field label="Nome do negócio">
                    <input
                      style={inputStyle}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="Nome da sua empresa"
                    />
                  </Field>
                  <Field
                    label="Segmento"
                    hint="Escolha o mais próximo. Isso define o jeito padrão da IA."
                  >
                    <select
                      style={inputStyle}
                      value={segmentId}
                      onChange={(e) => setSegmentId(e.target.value)}
                      disabled={segmentsQ.isLoading}
                    >
                      <option value="">
                        {segmentsQ.isLoading ? "Carregando…" : "Selecione"}
                      </option>
                      {segments.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  {selectedSegment?.description && (
                    <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>
                      {selectedSegment.description}
                    </p>
                  )}
                  <Field label="Descrição curta (opcional)">
                    <textarea
                      style={textareaStyle}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="O que vocês fazem, em uma frase."
                    />
                  </Field>
                </div>
              )}
              {currentId === "business_hours" && (
                <HoursEditor
                  hours={hours}
                  onChange={setHours}
                  timezone={timezone}
                  onTimezone={setTimezone}
                />
              )}
              {currentId === "contact" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <HintCallout>
                    A IA só divulga estes dados se em Agente IA → Comportamento a opção
                    “informar dados do negócio” estiver ligada (já vem ligada).
                  </HintCallout>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field
                      label="CEP"
                      hint={
                        viaCep.error ??
                        (viaCep.loading
                          ? "Buscando endereço…"
                          : "Ao completar 8 dígitos, rua, bairro, cidade e UF preenchem sozinhos.")
                      }
                    >
                      <input
                        style={inputStyle}
                        value={cep}
                        onChange={(e) => handleCepChange(e.target.value)}
                        placeholder="00000-000"
                        inputMode="numeric"
                        maxLength={9}
                      />
                    </Field>
                    <Field label="Telefone comercial">
                      <input
                        style={inputStyle}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </Field>
                  </div>
                  <Field label="Rua">
                    <input style={inputStyle} value={street} onChange={(e) => setStreet(e.target.value)} />
                  </Field>
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="Número">
                      <input style={inputStyle} value={number} onChange={(e) => setNumber(e.target.value)} />
                    </Field>
                    <Field label="Bairro">
                      <input
                        style={inputStyle}
                        value={neighborhood}
                        onChange={(e) => setNeighborhood(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    <Field label="Cidade">
                      <input style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} />
                    </Field>
                    <Field label="UF">
                      <input
                        style={inputStyle}
                        value={stateUf}
                        maxLength={2}
                        onChange={(e) => setStateUf(e.target.value.toUpperCase())}
                      />
                    </Field>
                  </div>
                  <Field label="Site">
                    <input
                      style={inputStyle}
                      value={site}
                      onChange={(e) => setSite(e.target.value)}
                      placeholder="https://"
                    />
                  </Field>
                  <ToggleRow
                    label="Enviar mensagem de boas-vindas no primeiro contato"
                    hint="Só entra quando a IA está desligada. Com a IA ligada, é ela quem cumprimenta."
                    value={welcomeEnabled}
                    onChange={setWelcomeEnabled}
                  />
                  <textarea
                    style={textareaStyle}
                    value={welcome}
                    disabled={!welcomeEnabled}
                    onChange={(e) => setWelcome(e.target.value)}
                  />
                </div>
              )}
              {currentId === "whatsapp" && <WhatsAppOnboardingPanel />}
              {currentId === "whatsapp_avisos" && <WhatsAppAvisosPanel />}
              {currentId === "instagram" && <SocialChannelOnboardingPanel platform="instagram" />}
              {currentId === "messenger" && <SocialChannelOnboardingPanel platform="facebook" />}
              {currentId === "ai_personality" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <ToggleRow
                    label="Agente IA ativo"
                    hint="Desligado, um humano precisa responder cada conversa."
                    value={aiEnabled}
                    onChange={setAiEnabled}
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    <Field label="Nome do assistente">
                      <input style={inputStyle} value={aiName} onChange={(e) => setAiName(e.target.value)} />
                    </Field>
                    <Field label="Tom de voz">
                      <select
                        style={inputStyle}
                        value={aiTone}
                        onChange={(e) => setAiTone(e.target.value as (typeof TONES)[number])}
                      >
                        {TONES.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <ToggleRow
                    label="A IA se apresenta pelo nome?"
                    value={introduceByName}
                    onChange={setIntroduceByName}
                  />
                  <ToggleRow
                    label="A IA menciona o nome do negócio?"
                    value={mentionBusiness}
                    onChange={setMentionBusiness}
                  />
                  <Field
                    label="Instruções específicas (opcional)"
                    hint="Regras só do seu negócio. O prompt do segmento já vem do chatzen."
                  >
                    <textarea
                      style={textareaStyle}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      placeholder="Ex.: nunca oferecer desconto sem autorização."
                    />
                  </Field>
                </div>
              )}
              {currentId === "ai_hours" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <HintCallout variant="warning">
                    <strong>Dois relógios.</strong> O passo anterior é “a loja está aberta?”. Este
                    é “o robô responde sozinho?”. Podem ser iguais ou diferentes. Ex.: loja 9h–18h,
                    IA 24h para captar leads de madrugada e transferir de manhã.
                  </HintCallout>
                  <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={aiAlwaysOpen}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        if (checked) {
                          hoursBeforeAlways.current = aiHours;
                          setAiHours(alwaysOpenAiHours());
                        } else {
                          setAiHours(hoursBeforeAlways.current ?? defaultAiHours());
                        }
                        setAiAlwaysOpen(checked);
                      }}
                    />
                    IA atende 24 horas, 7 dias
                  </label>
                  <button
                    type="button"
                    style={{ ...buttonSecondary, alignSelf: "flex-start" }}
                    onClick={() => {
                      setAiHours(copyBusinessHoursToAi(hours));
                      setAiAlwaysOpen(false);
                    }}
                  >
                    Copiar horário da loja
                  </button>
                  <AiHoursEditor hours={aiHours} onChange={setAiHours} disabled={aiAlwaysOpen} />
                  <ToggleRow
                    label="Enviar mensagem automaticamente fora do horário da IA"
                    hint="Desligado (padrão), o cliente não recebe texto automático à noite — evita spam."
                    value={offHoursEnabled}
                    onChange={setOffHoursEnabled}
                  />
                  <textarea
                    style={textareaStyle}
                    value={offHoursMsg}
                    disabled={!offHoursEnabled}
                    onChange={(e) => setOffHoursMsg(e.target.value)}
                  />
                </div>
              )}
              {currentId === "ai_transfer" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <p style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55, margin: 0 }}>
                    Fluxo: cliente escreve → IA responde → ou resolve, ou passa para um humano em
                    Conversas. Palavras como “reclamação” ou “atendente” disparam a transferência na
                    hora.
                  </p>
                  <Field label="Transferir após N mensagens sem resolução">
                    <input
                      style={inputStyle}
                      type="number"
                      min={1}
                      max={20}
                      value={maxMessages}
                      onChange={(e) => setMaxMessages(Number(e.target.value) || 5)}
                    />
                  </Field>
                  <Field label="Palavras-chave que pedem humano">
                    <div
                      className="flex flex-wrap gap-1"
                      style={{
                        padding: 6,
                        border: "1px solid var(--border)",
                        borderRadius: "var(--radius-control)",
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
                            type="button"
                            onClick={() => setKeywords(keywords.filter((x) => x !== k))}
                            style={{ border: 0, background: "transparent", cursor: "pointer" }}
                          >
                            ×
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
                        }}
                      />
                    </div>
                  </Field>
                </div>
              )}
              {currentId === "services" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  {services.length > 0 ? (
                    <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                      {services.map((s) => (
                        <li
                          key={s.id}
                          style={{
                            padding: "8px 0",
                            borderBottom: "1px solid var(--border)",
                            fontSize: 13,
                          }}
                        >
                          {s.name} · {s.duration_minutes} min · {formatCurrencyBRL(s.price_cents)}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
                      Nenhum serviço ainda. Cadastre pelo menos os principais.
                    </p>
                  )}
                  <div className="flex gap-2">
                    <input
                      style={{ ...inputStyle, flex: 1 }}
                      placeholder="Digite o nome do serviço"
                      value={newServiceName}
                      onChange={(e) => setNewServiceName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void addCustomService();
                        }
                      }}
                    />
                    <button type="button" style={buttonSecondary} onClick={() => void addCustomService()}>
                      Adicionar
                    </button>
                  </div>
                </div>
              )}
              {currentId === "scheduling" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <ToggleRow
                    label="A IA pode agendar horários automaticamente"
                    hint="Consulta a Agenda e confirma com o cliente. Precisa de serviços cadastrados."
                    value={autoSchedule}
                    onChange={setAutoSchedule}
                  />
                  {autoSchedule && (
                    <>
                      <Field label="Antecedência mínima (horas)">
                        <input
                          style={inputStyle}
                          type="number"
                          min={0}
                          max={720}
                          value={minAdvance}
                          onChange={(e) => setMinAdvance(Math.max(0, Number(e.target.value) || 0))}
                        />
                      </Field>
                      <ToggleRow
                        label="Pode remarcar"
                        value={canReschedule}
                        onChange={setCanReschedule}
                      />
                      <ToggleRow
                        label="Pode cancelar"
                        value={canCancel}
                        onChange={setCanCancel}
                      />
                      <Field label="Serviços que a IA pode agendar">
                        {services.length === 0 ? (
                          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            Cadastre serviços no passo anterior (ou pule e faça depois em Serviços).
                          </p>
                        ) : (
                          <div className="grid gap-2 md:grid-cols-2">
                            {services.map((s) => {
                              const checked = enabledServiceIds.includes(s.id);
                              return (
                                <label
                                  key={s.id}
                                  className="flex items-center gap-2"
                                  style={{
                                    padding: "8px 10px",
                                    border: "1px solid var(--border)",
                                    borderRadius: "var(--radius-control)",
                                    fontSize: 13,
                                    background: checked
                                      ? "color-mix(in oklab, var(--brand-400) 8%, transparent)"
                                      : "transparent",
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setEnabledServiceIds((arr) =>
                                        arr.includes(s.id)
                                          ? arr.filter((x) => x !== s.id)
                                          : [...arr, s.id],
                                      )
                                    }
                                  />
                                  {s.name}
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </Field>
                    </>
                  )}
                </div>
              )}
              {currentId === "ai_followup" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  {!aiEnabled && (
                    <HintCallout variant="warning">
                      A IA está desligada. O resgate só dispara com o agente ligado — volte em
                      Personalidade da IA se quiser usar este passo de verdade.
                    </HintCallout>
                  )}
                  <ToggleRow
                    label="Ativar resgate de leads com IA"
                    hint="Quando um lead com interesse real some ou não comparece, a IA volta a puxar a conversa. Só persegue quem demonstrou interesse. Nasce desligado."
                    value={followupEnabled}
                    onChange={setFollowupEnabled}
                  />
                  {followupEnabled && (
                    <>
                      <div className="grid gap-3 md:grid-cols-2">
                        <Field label="Número de tentativas (1 a 5)">
                          <input
                            style={inputStyle}
                            type="number"
                            min={1}
                            max={5}
                            value={followupMaxAttempts}
                            onChange={(e) =>
                              setFollowupMaxAttempts(
                                Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                              )
                            }
                          />
                        </Field>
                        <Field label="Horas de silêncio até considerar o lead frio">
                          <input
                            style={inputStyle}
                            type="number"
                            min={1}
                            max={336}
                            value={followupGhostHours}
                            onChange={(e) =>
                              setFollowupGhostHours(
                                Math.min(336, Math.max(1, Number(e.target.value) || 1)),
                              )
                            }
                          />
                        </Field>
                        <Field label="Horas após a falta para o primeiro contato">
                          <input
                            style={inputStyle}
                            type="number"
                            min={1}
                            max={336}
                            value={followupNoShowHours}
                            onChange={(e) =>
                              setFollowupNoShowHours(
                                Math.min(336, Math.max(1, Number(e.target.value) || 1)),
                              )
                            }
                          />
                        </Field>
                      </div>
                      <ToggleRow
                        label="Resgatar quem sumiu no meio da conversa"
                        value={followupOnGhost}
                        onChange={setFollowupOnGhost}
                      />
                      <ToggleRow
                        label="Resgatar quem faltou ao horário agendado"
                        value={followupOnNoShow}
                        onChange={setFollowupOnNoShow}
                      />
                      <ToggleRow
                        label="Só enviar dentro do horário de atendimento da IA"
                        hint="Se a hora calculada cair fora do horário, o envio vai para o próximo horário aberto."
                        value={followupRespectAiHours}
                        onChange={setFollowupRespectAiHours}
                      />
                      <p style={{ fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5, margin: 0 }}>
                        O card vai para a coluna Follow-up no Kanban. A IA para na hora em que o
                        lead responde.
                      </p>
                    </>
                  )}
                </div>
              )}
              {currentId === "team" && (
                <div className="flex flex-col" style={{ gap: 12 }}>
                  <p style={{ fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55, margin: 0 }}>
                    <strong style={{ color: "var(--text-primary)" }}>Manager</strong> configura o
                    workspace. <strong style={{ color: "var(--text-primary)" }}>Agente</strong> só
                    atende Conversas, Kanban e Agenda. O dono (você) já é manager.
                  </p>
                  <Field label="Nome">
                    <input
                      style={inputStyle}
                      name="zf-invite-name"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                    />
                  </Field>
                  <Field label="E-mail">
                    <input
                      style={inputStyle}
                      type="email"
                      name="zf-invite-email"
                      autoComplete="off"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  </Field>
                  <Field label="Senha inicial" hint="A pessoa entra com este e-mail e senha. Não há convite por link.">
                    <input
                      style={inputStyle}
                      type="password"
                      name="zf-invite-password"
                      autoComplete="new-password"
                      value={invitePassword}
                      onChange={(e) => setInvitePassword(e.target.value)}
                    />
                  </Field>
                  <Field label="Papel">
                    <select
                      style={inputStyle}
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as "agent" | "manager")}
                    >
                      <option value="agent">Agente (atende)</option>
                      <option value="manager">Manager (configura)</option>
                    </select>
                  </Field>
                  <button
                    type="button"
                    style={{ ...buttonSecondary, alignSelf: "flex-start" }}
                    disabled={invite.isPending || !inviteName.trim() || !inviteEmail.trim() || invitePassword.length < 6}
                    onClick={() => invite.mutate()}
                  >
                    {invite.isPending ? "Convidando…" : "Convidar agora"}
                  </button>
                </div>
              )}
              {currentId === "tour" && <TourBody />}
              {currentId === "finish" && (
                <FinishBody
                  businessName={businessName}
                  segmentName={selectedSegment?.name}
                  aiName={aiName}
                  aiEnabled={aiEnabled}
                  followupEnabled={followupEnabled}
                  serviceCount={services.length}
                  reviewMode={reviewMode}
                />
              )}
            </StepFrame>
          </div>
        </main>
      </div>

      <footer
        className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2"
        style={{
          padding: "12px 20px",
          borderTop: "1px solid var(--border)",
          background: "var(--bg-surface)",
        }}
      >
        <button
          type="button"
          style={buttonGhost}
          disabled={step === 0 || busy}
          onClick={() => go(adjacentStepIndex(step, -1, stepCtx))}
        >
          <ArrowLeft size={14} /> Voltar
        </button>
        <div className="flex items-center gap-2">
          {currentId === "whatsapp" && !whatsappConnected ? (
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Conecte um número para continuar
            </span>
          ) : null}
          {current.optional && currentId !== "finish" && (
            <button type="button" style={buttonGhost} disabled={busy} onClick={() => void handleSkip()}>
              Pular por agora
            </button>
          )}
          {currentId === "finish" ? (
            <button
              type="button"
              style={buttonPrimary}
              disabled={finish.isPending || !businessName.trim() || !segmentId}
              onClick={() => finish.mutate()}
            >
              {finish.isPending ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              {reviewMode ? "Salvar e ir às Conversas" : "Concluir e abrir Conversas"}
            </button>
          ) : (
            <button
              type="button"
              style={buttonPrimary}
              disabled={busy || (currentId === "whatsapp" && !whatsappConnected)}
              onClick={() => void handleNext()}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <ArrowRight size={14} />}
              Continuar
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}

function HoursEditor({
  hours,
  onChange,
  timezone,
  onTimezone,
}: {
  hours: BusinessHours;
  onChange: (h: BusinessHours) => void;
  timezone: string;
  onTimezone: (tz: string) => void;
}) {
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        {BUSINESS_DAY_ROWS.map((d, i) => {
          const h = hours[d.key] ?? { active: false, start: "08:00", end: "18:00" };
          return (
            <div
              key={d.key}
              className="flex items-center gap-3"
              style={{
                padding: "10px 12px",
                borderTop: i === 0 ? 0 : "1px solid var(--border)",
              }}
            >
              <label className="flex items-center gap-2" style={{ width: 110, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={h.active}
                  onChange={(e) =>
                    onChange({ ...hours, [d.key]: { ...h, active: e.target.checked } })
                  }
                />
                {d.label}
              </label>
              <TimeSelect
                value={h.start}
                disabled={!h.active}
                onChange={(v) => onChange({ ...hours, [d.key]: { ...h, start: v } })}
                style={{ ...inputStyle, width: 110, height: 32 }}
              />
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>até</span>
              <TimeSelect
                value={h.end}
                disabled={!h.active}
                onChange={(v) => onChange({ ...hours, [d.key]: { ...h, end: v } })}
                style={{ ...inputStyle, width: 110, height: 32 }}
              />
            </div>
          );
        })}
      </Card>
      <Field label="Fuso horário">
        <select style={inputStyle} value={timezone} onChange={(e) => onTimezone(e.target.value)}>
          {TIMEZONE_OPTIONS.map((tz) => (
            <option key={tz.value} value={tz.value}>
              {tz.label}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function AiHoursEditor({
  hours,
  onChange,
  disabled,
}: {
  hours: AiWorkingHours;
  onChange: (h: AiWorkingHours) => void;
  disabled?: boolean;
}) {
  return (
    <Card style={{ padding: 0, overflow: "hidden", opacity: disabled ? 0.6 : 1 }}>
      {BUSINESS_DAY_ROWS.map((d, i) => {
        const h = hours[d.aiKey] ?? { enabled: false, start: "08:00", end: "20:00" };
        return (
          <div
            key={d.aiKey}
            className="flex items-center gap-3"
            style={{
              padding: "10px 12px",
              borderTop: i === 0 ? 0 : "1px solid var(--border)",
            }}
          >
            <label className="flex items-center gap-2" style={{ width: 110, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={h.enabled}
                disabled={disabled}
                onChange={(e) =>
                  onChange({ ...hours, [d.aiKey]: { ...h, enabled: e.target.checked } })
                }
              />
              {d.label}
            </label>
            <TimeSelect
              value={h.start}
              disabled={!h.enabled || disabled}
              onChange={(v) => onChange({ ...hours, [d.aiKey]: { ...h, start: v } })}
              style={{ ...inputStyle, width: 110, height: 32 }}
            />
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>até</span>
            <TimeSelect
              value={h.end}
              disabled={!h.enabled || disabled}
              onChange={(v) => onChange({ ...hours, [d.aiKey]: { ...h, end: v } })}
              style={{ ...inputStyle, width: 110, height: 32 }}
            />
          </div>
        );
      })}
    </Card>
  );
}

function WelcomeBody({ reviewMode }: { reviewMode: boolean }) {
  const items = [
    { icon: MessageSquare, title: "Conversas", text: "O atendimento do dia. WhatsApp, Instagram e Messenger caem aqui." },
    { icon: Columns3, title: "Kanban", text: "As mesmas conversas em colunas (novo, em andamento, agendado…)." },
    { icon: Calendar, title: "Agenda e Serviços", text: "Horários e o que vocês vendem. A IA só agenda o que estiver cadastrado." },
    { icon: Bot, title: "Agente IA", text: "Robô com regras: horário próprio, transferência, resgate de leads e personalidade." },
    { icon: Plug, title: "Integrações", text: "Liga e desliga canais (oficial, QR, redes). Não é a tela de atender." },
    { icon: Users, title: "Atendentes", text: "Managers configuram; agentes atendem. Departamentos e rodízio são extras." },
  ];
  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <p style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>
        {reviewMode
          ? "Você já concluiu o guia. Pode rever qualquer passo — nada aqui apaga o que já está no ar sem você salvar."
          : "Vamos configurar o workspace nesta ordem. Passos opcionais podem ser pulados; o essencial (negócio, horários e IA) não."}
      </p>
      <div className="grid gap-2 md:grid-cols-2">
        {items.map(({ icon: Icon, title, text }) => (
          <Card key={title} style={{ padding: 14 }}>
            <div className="flex items-center gap-2" style={{ fontSize: 13, fontWeight: 600 }}>
              <Icon size={15} style={{ color: "var(--brand-400)" }} />
              {title}
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0", lineHeight: 1.45 }}>
              {text}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}

function TourBody() {
  const rest = [
    { icon: Users, title: "Profissionais", where: "Configurações → Profissionais", text: "Quem aparece na Agenda (pode ser o mesmo dos Atendentes ou só quem realiza o atendimento)." },
    { icon: Building2, title: "Departamentos", where: "Configurações → Atendentes", text: "Agrupa atendentes (vendas, suporte). Útil no rodízio e na transferência." },
    { icon: MessageSquare, title: "Mensagens prontas", where: "Configurações → Mensagens", text: "Confirmação de horário, lembrete, pesquisa de satisfação, ausência." },
    { icon: Share2, title: "Redes", where: "Redes no menu", text: "Publicar, comentários e automação comentário→DM. Integrações só liga a conta." },
    { icon: Columns3, title: "Kanban", where: "Kanban no menu", text: "Mova o card conforme o atendimento anda. Lead em resgate automático vai sozinho para a coluna Follow-up." },
    { icon: Bot, title: "Ajustes finos da IA", where: "Agente IA", text: "Perguntas antes de agendar, fotos/preço por serviço, testar o agente." },
  ];
  return (
    <div className="grid gap-2">
      {rest.map(({ icon: Icon, title, where, text }) => (
        <Card key={title} style={{ padding: 14 }}>
          <div className="flex items-center gap-2" style={{ fontSize: 13, fontWeight: 600 }}>
            <Icon size={15} style={{ color: "var(--brand-400)" }} />
            {title}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{where}</div>
          <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0", lineHeight: 1.45 }}>
            {text}
          </p>
        </Card>
      ))}
    </div>
  );
}

function FinishBody({
  businessName,
  segmentName,
  aiName,
  aiEnabled,
  followupEnabled,
  serviceCount,
  reviewMode,
}: {
  businessName: string;
  segmentName?: string;
  aiName: string;
  aiEnabled: boolean;
  followupEnabled: boolean;
  serviceCount: number;
  reviewMode: boolean;
}) {
  const rows = [
    { ok: !!businessName, label: `Negócio: ${businessName || "ainda sem nome"}` },
    { ok: !!segmentName, label: `Segmento: ${segmentName || "não escolhido"}` },
    { ok: true, label: `IA: ${aiEnabled ? `${aiName} ativa` : "pausada"}` },
    { ok: true, label: `Resgate de leads: ${followupEnabled ? "ligado" : "desligado"}` },
    { ok: serviceCount > 0, label: `Serviços: ${serviceCount}` },
  ];
  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      <p style={{ fontSize: 14, lineHeight: 1.55, margin: 0 }}>
        {reviewMode
          ? "Salvar de novo só atualiza o que você mudou nesta revisão."
          : "Ao concluir, o guia não trava mais a entrada. O próximo destino é Conversas — é lá que o WhatsApp aparece. Instagram, Facebook e publicar posts ficam em Integrações e Redes, quando você quiser — o sistema não interrompe com um login extra."}
      </p>
      <Card style={{ padding: 14 }}>
        {rows.map((r) => (
          <div
            key={r.label}
            className="flex items-center gap-2"
            style={{ fontSize: 13, padding: "6px 0" }}
          >
            <Check size={14} style={{ color: r.ok ? "#10B981" : "var(--text-muted)" }} />
            {r.label}
          </div>
        ))}
      </Card>
    </div>
  );
}
