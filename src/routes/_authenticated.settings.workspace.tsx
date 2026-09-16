import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Upload, X } from "lucide-react";
import {
  SettingsLayout,
  FieldGroup,
  Field,
  inputStyle,
  textareaStyle,
  buttonPrimary,
  buttonSecondary,
} from "@/features/settings/settings-layout";
import { HintCallout } from "@/components/field-hint";
import {
  listActiveSegments,
  getWorkspaceProfile,
  updateWorkspaceProfile,
  updateWorkspaceSegmentWithDefaults,
} from "@/lib/onboarding.functions";

import { ManagerOnly } from "@/components/manager-only";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { TimeSelect } from "@/components/time-select";
import { YesNoToggle } from "@/components/toggle-row";
import { YesNoCatalogEditor } from "@/components/yes-no-catalog-editor";
import { GENERAL_INFO_LABELS, GENERAL_INFO_NOTE_PLACEHOLDERS } from "@/lib/general-info-labels";
import { formatDocument, isValidDocument, type DocumentType } from "@/lib/cpf-cnpj";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { uploadChatMedia } from "@/lib/chat-media";
import { parseUiLocale, UI_LOCALES, type MessageKey, type UiLocale } from "@/i18n";
import { BUSINESS_TIMEZONES } from "@/i18n/timezones";
import {
  businessCountryOptions,
  currencyForCountry,
  DEFAULT_BUSINESS_COUNTRY,
  isBrazil,
  parseBusinessCountry,
  timezoneForCountry,
} from "@/lib/business-country";
import { formatPhoneAsYouType, phonePlaceholder } from "@/lib/phone";
import {
  DEFAULT_SERVICE_CURRENCY,
  parseServiceCurrency,
  SERVICE_CURRENCIES,
  serviceCurrencySymbol,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { useLocale } from "@/i18n/locale-provider";
import { setWorkspaceChatLocale, setWorkspaceUiLocale } from "@/i18n/i18n.functions";

type CustomFact = { id: string; label: string; value: boolean | null; note?: string };

export const Route = createFileRoute("/_authenticated/settings/workspace")({
  component: () => (
    <ManagerOnly>
      <WorkspacePage />
    </ManagerOnly>
  ),
});

const DAYS = [
  { key: "mon", labelKey: "days.mon" as const },
  { key: "tue", labelKey: "days.tue" as const },
  { key: "wed", labelKey: "days.wed" as const },
  { key: "thu", labelKey: "days.thu" as const },
  { key: "fri", labelKey: "days.fri" as const },
  { key: "sat", labelKey: "days.sat" as const },
  { key: "sun", labelKey: "days.sun" as const },
] as const;

type Hours = Record<string, { active: boolean; start: string; end: string }>;

function WorkspacePage() {
  const qc = useQueryClient();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const listSegmentsFn = useServerFn(listActiveSegments);
  const getProfileFn = useServerFn(getWorkspaceProfile);
  const updateProfileFn = useServerFn(updateWorkspaceProfile);
  const updateSegmentDefaultsFn = useServerFn(updateWorkspaceSegmentWithDefaults);

  const segmentsQ = useQuery({
    queryKey: ["active-segments"],
    queryFn: () => listSegmentsFn(),
  });
  const profileQ = useQuery({
    queryKey: ["workspace-profile"],
    queryFn: () => getProfileFn(),
  });

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [segmentId, setSegmentId] = React.useState<string>("");
  const [cep, setCep] = React.useState("");
  const [street, setStreet] = React.useState("");
  const [number, setNumber] = React.useState("");
  const [complement, setComplement] = React.useState("");
  const [neighborhood, setNeighborhood] = React.useState("");
  const [city, setCity] = React.useState("");
  const [stateUf, setStateUf] = React.useState("");
  const [cepLoading, setCepLoading] = React.useState(false);
  const [cepError, setCepError] = React.useState<string | null>(null);
  const [phone, setPhone] = React.useState("");
  const [site, setSite] = React.useState("");
  const [documentType, setDocumentType] = React.useState<DocumentType | "">("");
  const [documentNumber, setDocumentNumber] = React.useState("");
  const [legalName, setLegalName] = React.useState("");
  const [generalInfo, setGeneralInfo] = React.useState<Record<string, boolean>>({});
  const [segmentGeneralInfoDefaults, setSegmentGeneralInfoDefaults] = React.useState<string[]>([]);
  const [generalInfoIncludedOverride, setGeneralInfoIncludedOverride] = React.useState<
    string[] | null
  >(null);
  const [generalInfoNotes, setGeneralInfoNotes] = React.useState<Record<string, string>>({});
  const [customFacts, setCustomFacts] = React.useState<CustomFact[]>([]);
  const [newCustomFactLabel, setNewCustomFactLabel] = React.useState("");
  const [tz, setTz] = React.useState("America/Sao_Paulo");
  const [country, setCountry] = React.useState(DEFAULT_BUSINESS_COUNTRY);
  const brazil = isBrazil(country);
  const [serviceCurrency, setServiceCurrency] =
    React.useState<ServiceCurrency>(DEFAULT_SERVICE_CURRENCY);
  const [welcomeEnabled, setWelcomeEnabled] = React.useState(false);
  const [welcome, setWelcome] = React.useState(
    "Olá! Bem-vindo(a). Em instantes um atendente irá responder.",
  );
  const [hours, setHours] = React.useState<Hours>(() =>
    Object.fromEntries(
      DAYS.map((d) => [d.key, { active: d.key !== "sun", start: "08:00", end: "18:00" }]),
    ),
  );
  const [logoUrl, setLogoUrl] = React.useState("");
  const [uiLocale, setUiLocale] = React.useState<UiLocale>("pt");
  const [chatLocale, setChatLocale] = React.useState<UiLocale>("pt");
  const { t, locale } = useLocale();
  const setUiLocaleFn = useServerFn(setWorkspaceUiLocale);
  const setChatLocaleFn = useServerFn(setWorkspaceChatLocale);
  const [uploadingLogo, setUploadingLogo] = React.useState(false);
  const logoInputRef = React.useRef<HTMLInputElement>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmSwitch, setConfirmSwitch] = React.useState<null | {
    name: string;
  }>(null);

  // Hidrata estado quando o perfil carrega
  React.useEffect(() => {
    const p = profileQ.data as
      | {
          business_name?: string;
          business_description?: string;
          segment_id?: string | null;
          business_hours?: Hours | null;
          business_timezone?: string;
          welcome_message?: string;
          welcome_message_enabled?: boolean;
          business_address?: string;
          business_phone?: string;
          business_website?: string;
          business_logo_url?: string;
          business_cep?: string;
          business_street?: string;
          business_address_number?: string;
          business_address_complement?: string;
          business_neighborhood?: string;
          business_city?: string;
          business_state?: string;
          business_document_type?: DocumentType | null;
          business_document_number?: string;
          business_legal_name?: string;
          business_general_info?: Record<string, boolean>;
          business_general_info_included?: string[] | null;
          business_general_info_custom?: CustomFact[];
          business_general_info_notes?: Record<string, string>;
          segment_general_info_defaults?: string[];
          ui_locale?: string;
          chat_locale?: string;
          business_country?: string;
          service_currency?: string;
        }
      | undefined;
    if (!p) return;
    setName(p.business_name || "Meu Negócio");
    setDescription(p.business_description || "");
    setUiLocale(parseUiLocale(p.ui_locale));
    setChatLocale(parseUiLocale(p.chat_locale ?? p.ui_locale));
    setSegmentId(p.segment_id ?? "");
    if (p.business_hours && typeof p.business_hours === "object") {
      // "até 00:00" é ambíguo (meia-noite = início ou fim do dia?) — migra
      // silenciosamente pra "23:59" (fim do dia) ao carregar.
      const migrated = Object.fromEntries(
        Object.entries(p.business_hours).map(([k, v]) => [
          k,
          v.end === "00:00" ? { ...v, end: "23:59" } : v,
        ]),
      );
      setHours((prev) => ({ ...prev, ...migrated }));
    }
    if (p.business_timezone) setTz(p.business_timezone);
    setCountry(parseBusinessCountry(p.business_country));
    setServiceCurrency(
      p.service_currency
        ? parseServiceCurrency(p.service_currency)
        : currencyForCountry(p.business_country),
    );
    if (typeof p.welcome_message === "string" && p.welcome_message.length > 0) {
      setWelcome(p.welcome_message);
    }
    setWelcomeEnabled(p.welcome_message_enabled ?? false);
    // Fallback: se business_street vazio mas business_address legado preenchido, usa.
    const streetFromNew = p.business_street ?? "";
    setStreet(streetFromNew || p.business_address || "");
    setCep(p.business_cep ?? "");
    setNumber(p.business_address_number ?? "");
    setComplement(p.business_address_complement ?? "");
    setNeighborhood(p.business_neighborhood ?? "");
    setCity(p.business_city ?? "");
    setStateUf(p.business_state ?? "");
    if (typeof p.business_phone === "string") setPhone(p.business_phone);
    if (typeof p.business_website === "string") setSite(p.business_website);
    setLogoUrl(typeof p.business_logo_url === "string" ? p.business_logo_url : "");
    setDocumentType(p.business_document_type ?? "");
    setDocumentNumber(p.business_document_number ?? "");
    setLegalName(p.business_legal_name ?? "");
    setGeneralInfo(
      p.business_general_info && typeof p.business_general_info === "object"
        ? p.business_general_info
        : {},
    );
    setSegmentGeneralInfoDefaults(
      Array.isArray(p.segment_general_info_defaults) ? p.segment_general_info_defaults : [],
    );
    setGeneralInfoIncludedOverride(
      Array.isArray(p.business_general_info_included) ? p.business_general_info_included : null,
    );
    setCustomFacts(
      Array.isArray(p.business_general_info_custom) ? p.business_general_info_custom : [],
    );
    setGeneralInfoNotes(
      p.business_general_info_notes && typeof p.business_general_info_notes === "object"
        ? p.business_general_info_notes
        : {},
    );
  }, [profileQ.data]);

  // ViaCEP lookup quando CEP completa 8 dígitos
  const lookupCep = React.useCallback(
    async (raw: string) => {
      const clean = raw.replace(/\D/g, "");
      if (clean.length !== 8) return;
      setCepLoading(true);
      setCepError(null);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
        const json = (await res.json()) as {
          erro?: boolean;
          logradouro?: string;
          bairro?: string;
          localidade?: string;
          uf?: string;
        };
        if (json.erro) {
          setCepError(t("workspace.cepNotFound"));
          return;
        }
        if (json.logradouro) setStreet(json.logradouro);
        if (json.bairro) setNeighborhood(json.bairro);
        if (json.localidade) setCity(json.localidade);
        if (json.uf) setStateUf(json.uf);
      } catch {
        setCepError(t("workspace.cepFailed"));
      } finally {
        setCepLoading(false);
      }
    },
    [t],
  );

  const handleCepChange = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 8);
    const masked = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
    setCep(masked);
    setCepError(null);
    if (digits.length === 8) void lookupCep(digits);
  };

  const handleDocumentTypeChange = (t: DocumentType) => {
    setDocumentType((prev) => (prev === t ? "" : t));
    // Re-mascara os dígitos já digitados sobre o novo tipo, sem perder o que
    // a pessoa digitou (CPF e CNPJ têm formatos diferentes).
    setDocumentNumber((prev) => (t === documentType ? "" : formatDocument(prev, t)));
  };

  const handleDocumentNumberChange = (v: string) => {
    if (!documentType) return;
    setDocumentNumber(formatDocument(v, documentType));
  };

  const documentDigits = documentNumber.replace(/\D/g, "");
  const documentError =
    documentType && documentDigits.length > 0 && !isValidDocument(documentNumber, documentType)
      ? documentType === "pessoa_juridica"
        ? t("inbox.formCnpjInvalid")
        : t("inbox.formCpfInvalid")
      : null;

  const generalInfoIncludedKeys = generalInfoIncludedOverride ?? segmentGeneralInfoDefaults;
  const visibleGeneralInfoKeys = React.useMemo(
    () => Array.from(new Set([...generalInfoIncludedKeys, ...Object.keys(generalInfo)])),
    [generalInfoIncludedKeys, generalInfo],
  );

  const handleAddGeneralInfoKey = (key: string) => {
    // A lista na tela junta o catálogo do segmento com chaves já salvas.
    // Incluir no fim da lista visível — senão o campo novo entra no meio.
    setGeneralInfoIncludedOverride([...visibleGeneralInfoKeys, key]);
  };

  const handleRemoveGeneralInfoKey = (key: string) => {
    setGeneralInfoIncludedOverride(generalInfoIncludedKeys.filter((k) => k !== key));
    setGeneralInfo((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setGeneralInfoNotes((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleChangeGeneralInfoValue = (key: string, v: boolean | null) => {
    setGeneralInfo((prev) => {
      const next = { ...prev };
      if (v === null) delete next[key];
      else next[key] = v;
      return next;
    });
  };

  const handleChangeGeneralInfoNote = (key: string, note: string) => {
    setGeneralInfoNotes((prev) => {
      const next = { ...prev };
      if (!note) delete next[key];
      else next[key] = note;
      return next;
    });
  };

  const addCustomFact = () => {
    const label = newCustomFactLabel.trim();
    if (!label) return;
    setCustomFacts((prev) => [...prev, { id: crypto.randomUUID(), label, value: null }]);
    setNewCustomFactLabel("");
  };

  const removeCustomFact = (id: string) => {
    setCustomFacts((prev) => prev.filter((f) => f.id !== id));
  };

  const changeCustomFactValue = (id: string, v: boolean | null) => {
    setCustomFacts((prev) => prev.map((f) => (f.id === id ? { ...f, value: v } : f)));
  };

  const changeCustomFactNote = (id: string, note: string) => {
    setCustomFacts((prev) => prev.map((f) => (f.id === id ? { ...f, note } : f)));
  };

  const segments = segmentsQ.data?.segments ?? [];
  const selectedSegment = segments.find((s) => s.id === segmentId);
  const currentSegmentId =
    (profileQ.data as { segment_id?: string | null } | undefined)?.segment_id ?? null;
  const segmentChanged = !!currentSegmentId && segmentId !== currentSegmentId;

  const persist = async (applyDefaults: boolean) => {
    setSaving(true);
    try {
      if (applyDefaults) {
        await updateSegmentDefaultsFn({
          data: { business_name: name.trim(), segment_id: segmentId },
        });
      }
      // Sempre salva nome + horários + fuso + boas-vindas
      await updateProfileFn({
        data: {
          business_name: name.trim(),
          business_description: description.trim(),
          segment_id: segmentId,
          business_hours: hours,
          business_timezone: tz,
          business_country: country,
          service_currency: serviceCurrency,
          welcome_message: welcome,
          welcome_message_enabled: welcomeEnabled,
          business_cep: cep.trim(),
          business_street: street.trim(),
          business_address_number: number.trim(),
          business_address_complement: complement.trim(),
          business_neighborhood: neighborhood.trim(),
          business_city: city.trim(),
          business_state: stateUf.trim().toUpperCase(),
          // Mantém business_address legado sincronizado como string concatenada
          // para retrocompatibilidade com integrações antigas.
          business_address: [
            street.trim(),
            number.trim() && `, ${number.trim()}`,
            complement.trim() && ` — ${complement.trim()}`,
            neighborhood.trim() && ` — ${neighborhood.trim()}`,
            city.trim() && `, ${city.trim()}`,
            stateUf.trim() && `/${stateUf.trim().toUpperCase()}`,
            cep.trim() && ` — CEP ${cep.trim()}`,
          ]
            .filter(Boolean)
            .join(""),
          business_phone: phone.trim(),
          business_website: site.trim(),
          business_logo_url: logoUrl.trim(),
          business_document_type: documentType || null,
          business_document_number: documentType ? documentNumber.trim() : "",
          business_legal_name: documentType === "pessoa_juridica" ? legalName.trim() : "",
          business_general_info: generalInfo,
          business_general_info_included: generalInfoIncludedOverride,
          business_general_info_notes: generalInfoNotes,
          business_general_info_custom: customFacts,
        },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["workspace-profile"] }),
        qc.invalidateQueries({ queryKey: ["workspace-ai-config"] }),
        qc.invalidateQueries({ queryKey: ["workspace-ui-locale"] }),
      ]);
      toast.success(
        applyDefaults
          ? "Segmento atualizado e defaults da IA aplicados"
          : "Configurações do negócio salvas",
      );
      setConfirmSwitch(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!segmentId) {
      toast.error("Selecione um segmento");
      return;
    }
    if (!name.trim()) {
      toast.error("Informe o nome do negócio");
      return;
    }
    if (documentError) {
      toast.error(documentError);
      return;
    }
    if (segmentChanged) {
      setConfirmSwitch({ name: selectedSegment?.name ?? "novo segmento" });
      return;
    }
    await persist(false);
  };

  const handleLogo = async (file: File) => {
    if (!workspaceOwnerId) {
      toast.error("Carregando sua conta… tente novamente em instantes.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Imagem deve ter até 2 MB");
      return;
    }
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      toast.error("Use JPG, PNG ou WEBP");
      return;
    }
    setUploadingLogo(true);
    try {
      const { url } = await uploadChatMedia(file, workspaceOwnerId);
      setLogoUrl(url);
      if (name.trim() && segmentId) {
        await updateProfileFn({
          data: {
            business_name: name.trim(),
            segment_id: segmentId,
            business_hours: hours,
            business_logo_url: url,
          },
        });
        await qc.invalidateQueries({ queryKey: ["workspace-profile"] });
        toast.success("Logo atualizada");
      } else {
        toast.success("Logo enviada. Clique em Salvar para confirmar.");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha no upload");
    } finally {
      setUploadingLogo(false);
    }
  };

  const applyUiLocale = async (next: UiLocale) => {
    setUiLocale(next);
    qc.setQueryData(
      ["workspace-ui-locale"],
      (prev: { locale?: UiLocale; timezone?: string; chatLocale?: UiLocale } | undefined) => ({
        locale: next,
        timezone: prev?.timezone ?? "America/Sao_Paulo",
        chatLocale: prev?.chatLocale ?? chatLocale,
      }),
    );
    try {
      await setUiLocaleFn({ data: { locale: next } });
      await qc.invalidateQueries({ queryKey: ["workspace-ui-locale"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.saveError"));
    }
  };

  const applyChatLocale = async (next: UiLocale) => {
    setChatLocale(next);
    try {
      await setChatLocaleFn({ data: { locale: next } });
      await qc.invalidateQueries({ queryKey: ["workspace-ui-locale"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.saveError"));
    }
  };

  return (
    <SettingsLayout
      title={t("workspace.title")}
      description={t("workspace.description")}
      footer={
        <>
          <button style={buttonSecondary}>{t("common.cancel")}</button>
          <button style={buttonPrimary} onClick={handleSave} disabled={saving}>
            {saving ? t("common.saving") : t("common.save")}
          </button>
        </>
      }
    >
      <FieldGroup label={t("workspace.localeLabel")} hint={t("workspace.localeHint")}>
        <Field>
          <select
            style={inputStyle}
            value={uiLocale}
            onChange={(e) => void applyUiLocale(parseUiLocale(e.target.value))}
          >
            {UI_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {t(`workspace.localeNames.${loc}` as MessageKey)}
              </option>
            ))}
          </select>
        </Field>
      </FieldGroup>
      <FieldGroup label={t("workspace.chatLocaleLabel")} hint={t("workspace.chatLocaleHint")}>
        <Field>
          <select
            style={inputStyle}
            value={chatLocale}
            onChange={(e) => void applyChatLocale(parseUiLocale(e.target.value))}
          >
            {UI_LOCALES.map((loc) => (
              <option key={loc} value={loc}>
                {t(`workspace.localeNames.${loc}` as MessageKey)}
              </option>
            ))}
          </select>
        </Field>
      </FieldGroup>
      <FieldGroup label={t("workspace.identity")}>
        <div className="flex items-center gap-4">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={name || t("workspace.logoAlt")}
              style={{
                width: 64,
                height: 64,
                borderRadius: "var(--radius-modal)",
                objectFit: "cover",
                border: "1px solid var(--border)",
                background: "var(--bg-overlay)",
              }}
            />
          ) : (
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: "var(--radius-modal)",
                background: "var(--bg-overlay)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 600,
                fontSize: 20,
              }}
            >
              {name.charAt(0).toUpperCase()}
            </div>
          )}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLogo(file);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            style={buttonSecondary}
            className="flex items-center gap-2"
            disabled={uploadingLogo}
            onClick={() => logoInputRef.current?.click()}
          >
            <Upload size={14} />{" "}
            {uploadingLogo
              ? t("common.sending")
              : logoUrl
                ? t("workspace.changeLogo")
                : t("workspace.uploadLogo")}
          </button>
        </div>
        <Field label={t("workspace.name")}>
          <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t("workspace.descriptionField")}>
          <textarea
            style={textareaStyle}
            value={description}
            onChange={(e) => setDescription(e.target.value.slice(0, 500))}
            placeholder={t("workspace.descriptionPlaceholder")}
          />
        </Field>
        <Field label={t("workspace.segment")}>
          <select
            style={inputStyle}
            value={segmentId}
            onChange={(e) => setSegmentId(e.target.value)}
            disabled={segmentsQ.isLoading}
          >
            <option value="" disabled>
              {segmentsQ.isLoading ? t("common.loading") : t("workspace.selectSegment")}
            </option>
            {segments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {(s as { is_active?: boolean }).is_active === false
                  ? ` ${t("workspace.segmentInternal")}`
                  : ""}
              </option>
            ))}
          </select>
          {selectedSegment?.description && (
            <span style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
              {selectedSegment.description}
            </span>
          )}
        </Field>
      </FieldGroup>

      <FieldGroup label={t("workspace.contact")}>
        <HintCallout>{t("workspace.contactHint")}</HintCallout>

        {/* CEP e ViaCEP só existem no Brasil; fora daqui é campo livre. */}
        {brazil ? (
          <Field
            label={t("workspace.cep")}
            hint={cepError ?? (cepLoading ? t("workspace.lookingUpCep") : undefined)}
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
        ) : (
          <Field label={t("workspace.postalCode")}>
            <input
              style={inputStyle}
              value={cep}
              onChange={(e) => setCep(e.target.value)}
              maxLength={16}
            />
          </Field>
        )}
        <Field label={t("workspace.street")}>
          <input
            style={inputStyle}
            value={street}
            onChange={(e) => setStreet(e.target.value)}
            placeholder={t("workspace.streetPlaceholder")}
          />
        </Field>
        <div className="grid gap-3" style={{ gridTemplateColumns: "1fr 2fr" }}>
          <Field label={t("workspace.number")}>
            <input
              style={inputStyle}
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="123"
            />
          </Field>
          <Field label={t("workspace.complement")}>
            <input
              style={inputStyle}
              value={complement}
              onChange={(e) => setComplement(e.target.value)}
              placeholder="Ex.: Torre 2, Sala 33"
            />
          </Field>
        </div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "2fr 2fr 1fr" }}>
          <Field label={t("workspace.neighborhood")}>
            <input
              style={inputStyle}
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
            />
          </Field>
          <Field label={t("workspace.city")}>
            <input style={inputStyle} value={city} onChange={(e) => setCity(e.target.value)} />
          </Field>
          <Field label={brazil ? t("workspace.state") : t("workspace.region")}>
            <input
              style={inputStyle}
              value={stateUf}
              // Só o Brasil cabe em duas letras; "Andalucía" não.
              onChange={(e) =>
                setStateUf(brazil ? e.target.value.toUpperCase().slice(0, 2) : e.target.value)
              }
              maxLength={brazil ? 2 : 60}
              placeholder={brazil ? "SP" : ""}
            />
          </Field>
        </div>
        <Field label={t("workspace.phone")}>
          <input
            style={inputStyle}
            value={formatPhoneAsYouType(phone, country)}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={phonePlaceholder(country)}
            inputMode="tel"
          />
        </Field>
        <Field label={t("workspace.website")}>
          <input
            style={inputStyle}
            value={site}
            onChange={(e) => setSite(e.target.value)}
            placeholder="https://"
          />
        </Field>
      </FieldGroup>

      <FieldGroup
        label={t("workspace.tax")}
        hint={brazil ? t("workspace.taxHint") : t("workspace.taxIdHint")}
      >
        {/* CPF e CNPJ são documentos brasileiros. Fora do Brasil não faz
            sentido escolher entre os dois: é um campo só, sem validação de
            dígito verificador que não se aplica. */}
        {!brazil ? (
          <Field label={t("workspace.taxId")}>
            <input
              style={inputStyle}
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              maxLength={40}
            />
          </Field>
        ) : (
          <>
            <Field label={t("workspace.documentType")}>
              <div className="flex items-center gap-1">
                {[
                  { key: "pessoa_fisica" as const, label: t("workspace.cpf") },
                  { key: "pessoa_juridica" as const, label: t("workspace.cnpj") },
                ].map((opt) => {
                  const selected = documentType === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleDocumentTypeChange(opt.key)}
                      style={{
                        height: 28,
                        padding: "0 14px",
                        borderRadius: "var(--radius-pill)",
                        fontSize: 12,
                        fontWeight: 500,
                        border: "1px solid",
                        borderColor: selected ? "var(--brand-400)" : "var(--border)",
                        background: selected
                          ? "color-mix(in oklab, var(--brand-400) 15%, transparent)"
                          : "transparent",
                        color: selected ? "var(--brand-400)" : "var(--text-muted)",
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label={documentType === "pessoa_juridica" ? "CNPJ" : "CPF"}>
              <input
                style={inputStyle}
                value={documentNumber}
                onChange={(e) => handleDocumentNumberChange(e.target.value)}
                placeholder={
                  !documentType
                    ? t("workspace.pickDocumentType")
                    : documentType === "pessoa_juridica"
                      ? "00.000.000/0000-00"
                      : "000.000.000-00"
                }
                disabled={!documentType}
                inputMode="numeric"
                maxLength={documentType === "pessoa_juridica" ? 18 : 14}
              />
              {documentError && (
                <span style={{ fontSize: 11, color: "var(--danger)" }}>{documentError}</span>
              )}
            </Field>
            {documentType === "pessoa_juridica" && (
              <Field label={t("workspace.legalName")}>
                <input
                  style={inputStyle}
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="Ex.: Zap Serviços LTDA"
                />
              </Field>
            )}
          </>
        )}
      </FieldGroup>

      <FieldGroup label={t("workspace.generalInfo")}>
        <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: -4 }}>
          {t("workspace.generalInfoHint")}
        </p>
        <YesNoCatalogEditor
          includedKeys={visibleGeneralInfoKeys}
          values={generalInfo}
          notes={generalInfoNotes}
          notePlaceholders={GENERAL_INFO_NOTE_PLACEHOLDERS}
          labels={GENERAL_INFO_LABELS}
          onChangeValue={handleChangeGeneralInfoValue}
          onChangeNote={handleChangeGeneralInfoNote}
          onRemove={handleRemoveGeneralInfoKey}
          onAdd={handleAddGeneralInfoKey}
          emptyText={t("workspace.generalInfoEmpty")}
        />

        <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
            {t("workspace.customInfo")}
          </div>
          {customFacts.length > 0 ? (
            <div>
              {customFacts.map((f) => (
                <div
                  key={f.id}
                  style={{ padding: "8px 0", borderBottom: "1px solid var(--border)" }}
                >
                  <div className="flex items-center gap-2">
                    <div style={{ flex: 1, fontSize: 13, fontWeight: 500 }}>{f.label}</div>
                    <YesNoToggle value={f.value} onChange={(v) => changeCustomFactValue(f.id, v)} />
                    <button
                      type="button"
                      onClick={() => removeCustomFact(f.id)}
                      title={t("common.remove")}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: "var(--radius-pill)",
                        border: "1px solid var(--border)",
                        background: "transparent",
                        color: "var(--text-muted)",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  {f.value === true && (
                    <input
                      style={{
                        height: 30,
                        padding: "0 10px",
                        borderRadius: "var(--radius-control)",
                        border: "1px solid var(--border)",
                        background: "var(--bg-surface)",
                        color: "var(--text-primary)",
                        fontSize: 12,
                        outline: "none",
                        width: "100%",
                        marginTop: 6,
                      }}
                      placeholder={t("workspace.customInfoNote")}
                      value={f.note ?? ""}
                      onChange={(e) => changeCustomFactNote(f.id, e.target.value)}
                      maxLength={140}
                    />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {t("workspace.customInfoEmpty")}
            </p>
          )}
          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <input
              style={{ ...inputStyle, flex: 1 }}
              placeholder={t("workspace.customInfoPlaceholder")}
              value={newCustomFactLabel}
              onChange={(e) => setNewCustomFactLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomFact();
                }
              }}
            />
            <button type="button" style={buttonSecondary} onClick={addCustomFact}>
              + {t("common.add")}
            </button>
          </div>
        </div>
      </FieldGroup>

      <FieldGroup label={t("workspace.hours")}>
        <Card className="flex flex-col" style={{ overflow: "hidden", padding: 0 }}>
          {DAYS.map((d, i) => {
            const h = hours[d.key];
            return (
              <div
                key={d.key}
                className="flex items-center gap-3"
                style={{
                  padding: "10px 12px",
                  borderTop: i === 0 ? 0 : "1px solid var(--border)",
                  background: h.active ? "transparent" : "var(--bg-overlay)",
                }}
              >
                <label className="flex items-center gap-2" style={{ width: 130, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={h.active}
                    onChange={(e) =>
                      setHours({ ...hours, [d.key]: { ...h, active: e.target.checked } })
                    }
                  />
                  {t(d.labelKey)}
                </label>
                <TimeSelect
                  value={h.start}
                  disabled={!h.active}
                  onChange={(v) => setHours({ ...hours, [d.key]: { ...h, start: v } })}
                  style={{ ...inputStyle, width: 110, height: 32 }}
                />
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {t("common.until")}
                </span>
                <TimeSelect
                  value={h.end}
                  disabled={!h.active}
                  onChange={(v) => setHours({ ...hours, [d.key]: { ...h, end: v } })}
                  style={{ ...inputStyle, width: 110, height: 32 }}
                />
                {!h.active && (
                  <span style={{ fontSize: 12, color: "var(--text-muted)", marginLeft: "auto" }}>
                    {t("common.closed")}
                  </span>
                )}
              </div>
            );
          })}
        </Card>
        <Field label={t("workspace.country")} hint={t("workspace.countryHint")}>
          <select
            style={inputStyle}
            value={country}
            onChange={(e) => {
              const next = e.target.value;
              setCountry(next);
              // Trocar de país reposiciona moeda e fuso; o lojista pode
              // ajustar depois (turismo na Argentina cobra em dólar).
              setServiceCurrency(currencyForCountry(next));
              setTz(timezoneForCountry(next));
            }}
          >
            {businessCountryOptions(locale).map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("workspace.serviceCurrency")} hint={t("workspace.serviceCurrencyHint")}>
          <select
            style={inputStyle}
            value={serviceCurrency}
            onChange={(e) => setServiceCurrency(parseServiceCurrency(e.target.value))}
          >
            {SERVICE_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {`${serviceCurrencySymbol(c, locale)} ${c.toUpperCase()}`}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("workspace.timezone")}>
          <select style={inputStyle} value={tz} onChange={(e) => setTz(e.target.value)}>
            {BUSINESS_TIMEZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {t(z.labelKey)}
              </option>
            ))}
          </select>
        </Field>
      </FieldGroup>

      <FieldGroup label={t("workspace.welcome")}>
        <label className="flex items-center gap-2" style={{ fontSize: 13 }}>
          <input
            type="checkbox"
            checked={welcomeEnabled}
            onChange={(e) => setWelcomeEnabled(e.target.checked)}
          />
          {t("workspace.welcomeEnable")}
        </label>
        <Field hint={t("workspace.welcomeHint")}>
          <textarea
            style={textareaStyle}
            value={welcome}
            disabled={!welcomeEnabled}
            onChange={(e) => setWelcome(e.target.value)}
            rows={4}
          />
        </Field>
      </FieldGroup>

      <ConfirmDialog
        open={!!confirmSwitch}
        onClose={() => !saving && setConfirmSwitch(null)}
        onConfirm={() => persist(true)}
        title={t("workspace.switchSegmentTitle", { name: confirmSwitch?.name ?? "" })}
        description={t("workspace.switchSegmentBody")}
        confirmLabel={t("workspace.switchSegmentConfirm")}
        destructive={false}
      />
    </SettingsLayout>
  );
}
