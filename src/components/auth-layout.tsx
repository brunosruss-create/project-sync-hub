import * as React from "react";
import { Link } from "@tanstack/react-router";
import { BrandLockup } from "@/components/brand-mark";
import { useLocale } from "@/i18n/locale-provider";
import { publicHomePath } from "@/i18n/public-locale";
import { WhatsAppFloatButton } from "@/features/marketing/whatsapp-float-button";
import "@/components/auth-layout.css";

type Props = {
  title: string;
  subtitle?: string;
  /** Coluna esquerda — ex.: Google OAuth */
  social?: React.ReactNode;
  /** Aviso legal abaixo do Google (aceite implícito) */
  socialLegal?: React.ReactNode;
  /** Rótulo opcional acima do formulário à direita */
  formKicker?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  salesWhatsAppE164?: string | null;
};

export function AuthLayout({
  title,
  subtitle,
  social,
  socialLegal,
  formKicker,
  children,
  footer,
  salesWhatsAppE164,
}: Props) {
  const { t, locale } = useLocale();
  const homePath = publicHomePath(locale);
  const hasSocial = Boolean(social);

  return (
    <div className="auth-split-page page-enter">
      <div className="auth-split-shell">
        <Link to={homePath} className="auth-split-brand">
          <BrandLockup markSize={24} wordHeight={15} />
          <span className="auth-split-brand-tag">{t("auth.tagline")}</span>
        </Link>

        <div className={`auth-split-card ${hasSocial ? "" : "is-form-only"}`}>
          {hasSocial ? (
            <aside className="auth-split-social">
              <h1>{title}</h1>
              {subtitle ? <p className="auth-split-social-lead">{subtitle}</p> : null}
              <div className="auth-split-social-actions">{social}</div>
              {socialLegal ? <div className="auth-split-google-legal">{socialLegal}</div> : null}
            </aside>
          ) : null}

          <div className="auth-split-form">
            {!hasSocial ? (
              <>
                <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>{title}</h1>
                {subtitle ? (
                  <p style={{ marginTop: 6, marginBottom: 20, fontSize: 13, color: "var(--text-muted)" }}>
                    {subtitle}
                  </p>
                ) : null}
              </>
            ) : formKicker ? (
              <p className="auth-split-form-kicker">{formKicker}</p>
            ) : null}
            {children}
            {footer ? <p className="auth-split-form-footer">{footer}</p> : null}
          </div>
        </div>

        <div className="auth-split-page-footer">
          © {new Date().getFullYear()} chatzen ·{" "}
          <Link to="/termos">{t("marketing.terms")}</Link>
          {" · "}
          <Link to="/privacidade">{t("marketing.privacy")}</Link>
        </div>
      </div>
      <WhatsAppFloatButton salesWhatsAppE164={salesWhatsAppE164} />
    </div>
  );
}
