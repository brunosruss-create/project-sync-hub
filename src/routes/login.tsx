import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { GoogleButton } from "@/components/google-button";
import { AuthLayout } from "@/components/auth-layout";
import { useLocale } from "@/i18n/locale-provider";
import { publicAuthPath } from "@/i18n/public-locale";
import { isGoogleAuthEnabled } from "@/lib/google-auth-enabled";
import {
  goAfterAuthCheckingAdmin,
  rememberAuthRedirect,
  resolveAuthContinuePath,
} from "@/lib/auth-redirect";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";
import { getPublicChatzenSalesWhatsApp } from "@/lib/chatzen-sales-whatsapp.functions";

export const Route = createFileRoute("/login")({
  loader: () => getPublicChatzenSalesWhatsApp(),
  component: LoginPage,
});

function LoginPage() {
  const { e164: salesWhatsAppE164 } = Route.useLoaderData();
  const { t, locale } = useLocale();
  const { signIn, user } = useAuth();
  const afterLogin =
    typeof window === "undefined"
      ? null
      : resolveAuthContinuePath(new URLSearchParams(window.location.search), { login: true });
  const emailRef = React.useRef<HTMLInputElement>(null);
  const googleOn = isGoogleAuthEnabled();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    emailRef.current?.focus();
  }, []);

  React.useEffect(() => {
    persistReferralFromSearch(new URLSearchParams(window.location.search));
    rememberAuthRedirect(afterLogin);
  }, [afterLogin]);

  React.useEffect(() => {
    if (!user) return;
    void goAfterAuthCheckingAdmin(afterLogin);
  }, [user, afterLogin]);

  const validateEmail = () => {
    if (!email) return t("auth.emailRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return t("auth.emailInvalid");
    return undefined;
  };
  const validatePassword = () => {
    if (!password) return t("auth.passwordRequired");
    return undefined;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const eErr = validateEmail();
    const pErr = validatePassword();
    if (eErr || pErr) {
      setErrors({ email: eErr, password: pErr });
      return;
    }
    setLoading(true);
    const { error } = await signIn(email, password);
    setLoading(false);
    if (error) return toast.error(error.message);
    toast.success(t("auth.welcomeBack"));
    void goAfterAuthCheckingAdmin(afterLogin);
  };

  const signupHref = publicAuthPath(
    "/signup",
    locale,
    afterLogin ? { redirect: afterLogin } : undefined,
  );

  return (
    <AuthLayout
      title={t("auth.loginTitle")}
      subtitle={t("auth.loginSubtitle")}
      formKicker={googleOn ? t("auth.loginFormKicker") : undefined}
      salesWhatsAppE164={salesWhatsAppE164}
      social={googleOn ? <GoogleButton label={t("auth.googleEnter")} /> : undefined}
      socialLegal={
        googleOn ? (
          <>
            {t("auth.googleTermsBefore")}{" "}
            <Link to="/termos">{t("marketing.terms")}</Link> {t("auth.agreeAnd")}{" "}
            <Link to="/privacidade">{t("marketing.privacy")}</Link>.
          </>
        ) : undefined
      }
      footer={
        <>
          {t("auth.newHere")}{" "}
          <a href={signupHref} style={{ color: "var(--brand-400)", fontWeight: 500 }}>
            {t("auth.createAccount")}
          </a>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email" style={{ fontSize: 12 }}>
            {t("auth.email")}
          </Label>
          <Input
            ref={emailRef}
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, email: validateEmail() }))}
            placeholder={t("auth.placeholderEmail")}
            autoComplete="email"
            aria-invalid={!!errors.email}
          />
          {errors.email && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.email}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" style={{ fontSize: 12 }}>
              {t("auth.password")}
            </Label>
            <Link
              to="/forgot-password"
              style={{ fontSize: 11, color: "var(--text-muted)" }}
            >
              {t("auth.forgot")}
            </Link>
          </div>
          <PasswordInput
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, password: validatePassword() }))}
            placeholder="••••••••"
            autoComplete="current-password"
            aria-invalid={!!errors.password}
          />
          {errors.password && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.password}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 size={14} className="animate-spin" />}
          {loading ? t("auth.entering") : t("auth.enter")}
        </Button>
      </form>
    </AuthLayout>
  );
}
