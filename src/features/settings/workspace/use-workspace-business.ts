import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  listActiveSegments,
  getWorkspaceProfile,
  updateWorkspaceProfile,
  updateWorkspaceSegmentWithDefaults,
} from "@/lib/onboarding.functions";
import { formatDocument, isValidDocument, type DocumentType } from "@/lib/cpf-cnpj";
import { useWorkspaceOwnerId } from "@/hooks/use-workspace-owner";
import { uploadChatMedia } from "@/lib/chat-media";
import { parseUiLocale, type UiLocale } from "@/i18n";
import {
  currencyForCountry,
  DEFAULT_BUSINESS_COUNTRY,
  isBrazil,
  parseBusinessCountry,
  timezoneForCountry,
} from "@/lib/business-country";
import {
  DEFAULT_SERVICE_CURRENCY,
  parseServiceCurrency,
  type ServiceCurrency,
} from "@/lib/service-currency";
import { useLocale } from "@/i18n/locale-provider";
import { setWorkspaceChatLocale, setWorkspaceUiLocale } from "@/i18n/i18n.functions";
import {
  defaultBusinessHours,
  type Hours,
  type WorkspaceProfilePayload,
} from "./workspace-types";

export function useWorkspaceBusiness() {
  const qc = useQueryClient();
  const { workspaceOwnerId } = useWorkspaceOwnerId();
  const listSegmentsFn = useServerFn(listActiveSegments);
  const getProfileFn = useServerFn(getWorkspaceProfile);
  const updateProfileFn = useServerFn(updateWorkspaceProfile);
  const updateSegmentDefaultsFn = useServerFn(updateWorkspaceSegmentWithDefaults);
  const setUiLocaleFn = useServerFn(setWorkspaceUiLocale);
  const setChatLocaleFn = useServerFn(setWorkspaceChatLocale);
  const { t, locale } = useLocale();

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
  const [tz, setTz] = React.useState("America/Sao_Paulo");
  const [country, setCountry] = React.useState(DEFAULT_BUSINESS_COUNTRY);
  const brazil = isBrazil(country);
  const [serviceCurrency, setServiceCurrency] =
    React.useState<ServiceCurrency>(DEFAULT_SERVICE_CURRENCY);
  const [welcomeEnabled, setWelcomeEnabled] = React.useState(false);
  const [welcome, setWelcome] = React.useState(
    "Olá! Bem-vindo(a). Em instantes um atendente irá responder.",
  );
  const [hours, setHours] = React.useState<Hours>(() => defaultBusinessHours());
  const [logoUrl, setLogoUrl] = React.useState("");
  const [uiLocale, setUiLocale] = React.useState<UiLocale>("pt");
  const [chatLocale, setChatLocale] = React.useState<UiLocale>("pt");
  const [uploadingLogo, setUploadingLogo] = React.useState(false);
  const logoInputRef = React.useRef<HTMLInputElement>(null);
  const [saving, setSaving] = React.useState(false);
  const [confirmSwitch, setConfirmSwitch] = React.useState<null | { name: string }>(null);

  React.useEffect(() => {
    const p = profileQ.data as WorkspaceProfilePayload | undefined;
    if (!p) return;
    setName(p.business_name || "Meu Negócio");
    setDescription(p.business_description || "");
    setUiLocale(parseUiLocale(p.ui_locale));
    setChatLocale(parseUiLocale(p.chat_locale ?? p.ui_locale));
    setSegmentId(p.segment_id ?? "");
    if (p.business_hours && typeof p.business_hours === "object") {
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
  }, [profileQ.data]);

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

  const handleDocumentTypeChange = (doc: DocumentType) => {
    setDocumentType((prev) => (prev === doc ? "" : doc));
    setDocumentNumber((prev) => (doc === documentType ? "" : formatDocument(prev, doc)));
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

  const setCountryAndDefaults = (next: string) => {
    setCountry(next);
    setServiceCurrency(currencyForCountry(next));
    setTz(timezoneForCountry(next));
  };

  return {
    t,
    locale,
    saving,
    confirmSwitch,
    setConfirmSwitch,
    persist,
    handleSave,
    segmentsQ,
    profileQ,
    segments,
    name,
    setName,
    description,
    setDescription,
    segmentId,
    setSegmentId,
    cep,
    setCep,
    handleCepChange,
    cepLoading,
    cepError,
    street,
    setStreet,
    number,
    setNumber,
    complement,
    setComplement,
    neighborhood,
    setNeighborhood,
    city,
    setCity,
    stateUf,
    setStateUf,
    brazil,
    phone,
    setPhone,
    site,
    setSite,
    documentType,
    handleDocumentTypeChange,
    documentNumber,
    setDocumentNumber,
    handleDocumentNumberChange,
    documentError,
    legalName,
    setLegalName,
    tz,
    setTz,
    country,
    setCountryAndDefaults,
    serviceCurrency,
    setServiceCurrency,
    welcomeEnabled,
    setWelcomeEnabled,
    welcome,
    setWelcome,
    hours,
    setHours,
    logoUrl,
    uploadingLogo,
    logoInputRef,
    handleLogo,
    uiLocale,
    applyUiLocale,
    chatLocale,
    applyChatLocale,
  };
}

export type WorkspaceBusinessState = ReturnType<typeof useWorkspaceBusiness>;
