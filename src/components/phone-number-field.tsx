import * as React from "react";
import { Phone } from "lucide-react";
import {
  BUSINESS_COUNTRIES,
  businessCountryOptions,
  callingCodeForCountry,
  parseBusinessCountry,
} from "@/lib/business-country";
import { applyPhoneAsYouType, phonePlaceholder } from "@/lib/phone";
import { useLocale } from "@/i18n/locale-provider";

export type PhoneNumberFieldProps = {
  phoneCountry: string;
  onPhoneCountryChange: (code: string) => void;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  borderColor?: string;
  onPaste?: (text: string) => void;
  trailing?: React.ReactNode;
};

/**
 * Telefone manual com DDI escolhível — contato pode ser de outro país que o negócio.
 */
export function PhoneNumberField({
  phoneCountry,
  onPhoneCountryChange,
  value,
  onChange,
  disabled,
  inputRef,
  borderColor = "var(--border-strong)",
  onPaste,
  trailing,
}: PhoneNumberFieldProps) {
  const { t, locale } = useLocale();
  const options = React.useMemo(() => businessCountryOptions(locale), [locale]);

  const handleCountryChange = (code: string) => {
    const next = parseBusinessCountry(code);
    onPhoneCountryChange(next);
    if (value.trim()) onChange(applyPhoneAsYouType(value, next));
  };

  const selectStyle: React.CSSProperties = {
    height: 38,
    minWidth: 0,
    maxWidth: 132,
    flex: "0 1 132px",
    padding: "0 8px",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--text-primary)",
    background: "var(--bg-base)",
    border: `1px solid ${borderColor}`,
    borderRadius: "var(--radius-card)",
    outline: "none",
    cursor: disabled ? "not-allowed" : "pointer",
  };

  return (
    <div style={{ display: "flex", gap: 8, alignItems: "stretch" }}>
      <select
        aria-label={t("inbox.phoneCountry")}
        value={parseBusinessCountry(phoneCountry)}
        disabled={disabled}
        onChange={(e) => handleCountryChange(e.target.value)}
        style={selectStyle}
        title={t("inbox.phoneCountry")}
      >
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            +{callingCodeForCountry(o.code)} {o.code}
          </option>
        ))}
      </select>
      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
        <span
          style={{
            position: "absolute",
            left: 10,
            top: "50%",
            transform: "translateY(-50%)",
            color: "var(--text-muted)",
            pointerEvents: "none",
          }}
          aria-hidden
        >
          <Phone size={13} />
        </span>
        <input
          ref={inputRef}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(applyPhoneAsYouType(e.target.value, phoneCountry))}
          onPaste={(e) => {
            const txt = e.clipboardData.getData("text");
            if (!txt) return;
            e.preventDefault();
            const pasted = applyPhoneAsYouType(txt, phoneCountry);
            onChange(pasted);
            onPaste?.(txt);
          }}
          placeholder={phonePlaceholder(phoneCountry)}
          inputMode="tel"
          autoComplete="tel"
          style={{
            width: "100%",
            height: 38,
            padding: trailing ? "0 36px 0 34px" : "0 12px 0 34px",
            fontSize: 14,
            color: "var(--text-primary)",
            background: "var(--bg-base)",
            border: `1px solid ${borderColor}`,
            borderRadius: "var(--radius-card)",
            outline: "none",
            transition: "border-color .15s",
          }}
        />
        {trailing ? (
          <span
            style={{
              position: "absolute",
              right: 10,
              top: "50%",
              transform: "translateY(-50%)",
            }}
          >
            {trailing}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Países suportados no seletor (para testes / docs). */
export const PHONE_FIELD_COUNTRIES = BUSINESS_COUNTRIES;
