import { Link } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { HintCallout } from "@/components/field-hint";
import { Card } from "@/components/ui/card";
import { TimeSelect } from "@/components/time-select";
import {
  FieldGroup,
  Field,
  inputStyle,
  textareaStyle,
  buttonSecondary,
} from "@/features/settings/settings-layout";
import { UI_LOCALES, type MessageKey } from "@/i18n";
import { parseUiLocale } from "@/i18n";
import { BUSINESS_TIMEZONES } from "@/i18n/timezones";
import { businessCountryOptions } from "@/lib/business-country";
import { applyPhoneAsYouType, phonePlaceholder } from "@/lib/phone";
import { SERVICE_CURRENCIES, parseServiceCurrency, serviceCurrencySymbol } from "@/lib/service-currency";
import type { WorkspaceBusinessState } from "./use-workspace-business";
import { WORKSPACE_DAYS as DAYS } from "./workspace-types";

type Props = { state: WorkspaceBusinessState };

export function WorkspaceBusinessForm({ state }: Props) {
  const {
    t,
    locale,
    segmentsQ,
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
  } = state;

  const selectedSegment = segments.find((s) => s.id === segmentId);

  return (
    <>
      <FieldGroup label={t("workspace.regionAndLocale")} hint={t("workspace.regionAndLocaleHint")}>
        <Field label={t("workspace.localeLabel")} hint={t("workspace.localeHint")}>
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
        <Field label={t("workspace.chatLocaleLabel")} hint={t("workspace.chatLocaleHint")}>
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
        <Field label={t("workspace.country")} hint={t("workspace.countryHint")}>
          <select
            style={inputStyle}
            value={country}
            onChange={(e) => setCountryAndDefaults(e.target.value)}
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
            />
          </Field>
        ) : (
          <Field label={t("workspace.postalCode")}>
            <input style={inputStyle} value={cep} onChange={(e) => setCep(e.target.value)} />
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
        <div className="grid gap-3 md:grid-cols-2">
          <Field label={t("workspace.number")}>
            <input style={inputStyle} value={number} onChange={(e) => setNumber(e.target.value)} />
          </Field>
          <Field label={t("workspace.complement")}>
            <input
              style={inputStyle}
              value={complement}
              onChange={(e) => setComplement(e.target.value)}
            />
          </Field>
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
            value={phone}
            onChange={(e) => setPhone(applyPhoneAsYouType(e.target.value, country))}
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
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("common.until")}</span>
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
      </FieldGroup>

      <FieldGroup label={t("workspace.welcome")}>
        <HintCallout>
          {t("workspace.welcomeMessagesHintBefore")}{" "}
          <Link
            to="/settings/messages"
            style={{ fontWeight: 600, color: "var(--brand-400)", textDecoration: "none" }}
          >
            {t("settingsNav.messages")}
          </Link>
          {t("workspace.welcomeMessagesHintAfter")}
        </HintCallout>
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
    </>
  );
}
