import * as React from "react";
import { Link } from "@tanstack/react-router";
import { useLocale } from "@/i18n/locale-provider";
import {
  persistCookieConsent,
  readCookieConsent,
  type CookieConsent,
} from "@/lib/cookie-consent";
import { grantMetaMarketingConsent } from "@/lib/meta-pixel";

export function CookieConsentBanner({
  showEssentialOnlyButton = false,
}: {
  showEssentialOnlyButton?: boolean;
}) {
  const { t } = useLocale();
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    setVisible(readCookieConsent() === null);
  }, []);

  const choose = (value: CookieConsent) => {
    persistCookieConsent(value);
    if (value === "all") grantMetaMarketingConsent();
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label={t("marketing.cookieTitle")}
      aria-describedby="chatzen-cookie-copy"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: 16,
        zIndex: 80,
        maxWidth: 560,
        margin: "0 auto",
        padding: "16px 18px",
        borderRadius: 14,
        border: "1px solid var(--border)",
        background: "var(--bg-elevated, var(--bg-base))",
        color: "var(--text-primary)",
        letterSpacing: "normal",
        boxShadow: "0 12px 40px rgba(0,0,0,.28)",
      }}
    >
      <p id="chatzen-cookie-copy" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
        {t("marketing.cookieBody")}{" "}
        <Link to="/privacidade" style={{ color: "var(--brand-400)", fontWeight: 500 }}>
          {t("marketing.privacy")}
        </Link>.
      </p>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginTop: 12,
          justifyContent: "flex-end",
        }}
      >
        {showEssentialOnlyButton && (
          <button type="button" onClick={() => choose("necessary")} style={secondaryBtn}>
            {t("marketing.cookieNecessary")}
          </button>
        )}
        <button type="button" onClick={() => choose("all")} style={primaryBtn}>
          {t("marketing.cookieAccept")}
        </button>
      </div>
    </div>
  );
}

const secondaryBtn: React.CSSProperties = {
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text-primary)",
  borderRadius: 8,
  padding: "8px 12px",
  fontSize: 13,
  fontWeight: 500,
  cursor: "pointer",
};

const primaryBtn: React.CSSProperties = {
  ...secondaryBtn,
  border: "none",
  background: "var(--brand-400)",
  color: "#0a0a0a",
};
