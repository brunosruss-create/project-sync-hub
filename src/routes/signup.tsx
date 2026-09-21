import * as React from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/password-input";
import { PasswordStrength, scorePassword } from "@/components/password-strength";
import { GoogleButton } from "@/components/google-button";
import { AuthLayout } from "@/components/auth-layout";
import { isGoogleAuthEnabled } from "@/lib/google-auth-enabled";
import { isTurnstileEnabled } from "@/lib/turnstile-enabled";
import { TurnstileField } from "@/components/turnstile-field";
import {
  goAfterAuthCheckingAdmin,
  peekAuthRedirect,
  rememberAuthRedirect,
  resolveAuthContinuePath,
} from "@/lib/auth-redirect";
import {
  AUTH_MSG_ALREADY_WRONG_PASSWORD,
  mapAuthErrorToPt,
  shouldSignInAfterSignupError,
} from "@/lib/auth-errors";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";
import { useLocale } from "@/i18n/locale-provider";
import { persistPublicLocale, publicAuthPath } from "@/i18n/public-locale";
import { getPublicChatzenSalesWhatsApp } from "@/lib/chatzen-sales-whatsapp.functions";
import { registerPublicSignup } from "@/lib/public-signup.functions";

export const Route = createFileRoute("/signup")({
  loader: () => getPublicChatzenSalesWhatsApp(),
  component: SignupPage,
});

function SignupPage() {
  const { e164: salesWhatsAppE164 } = Route.useLoaderData();
  const { t, locale } = useLocale();
  const { signIn, user } = useAuth();
  const registerFn = useServerFn(registerPublicSignup);
  const continueTo =
    typeof window === "undefined"
      ? null
      : resolveAuthContinuePath(new URLSearchParams(window.location.search));
  const nameRef = React.useRef<HTMLInputElement>(null);
  const inFlight = React.useRef(false);
  const googleOn = isGoogleAuthEnabled();
  const turnstileOn = isTurnstileEnabled();

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [acceptedTerms, setAcceptedTerms] = React.useState(false);
  const [errors, setErrors] = React.useState<{
    fullName?: string;
    email?: string;
    password?: string;
    terms?: string;
  }>({});
  const [loading, setLoading] = React.useState(false);
  const [turnstileToken, setTurnstileToken] = React.useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = React.useState(0);
  const onTurnstileToken = React.useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);
  const bumpTurnstile = () => {
    setTurnstileToken(null);
    setTurnstileResetKey((k) => k + 1);
  };
  const turnstileReady = !turnstileOn || Boolean(turnstileToken?.trim());

  React.useEffect(() => {
    persistPublicLocale(locale);
    persistReferralFromSearch(new URLSearchParams(window.location.search));
    if (continueTo) rememberAuthRedirect(continueTo);
  }, [continueTo, locale]);

  React.useEffect(() => {
    nameRef.current?.focus();
  }, []);

  const postSignupDest = React.useCallback(
    () => continueTo ?? peekAuthRedirect(),
    [continueTo],
  );

  React.useEffect(() => {
    if (!user) return;
    void goAfterAuthCheckingAdmin(postSignupDest());
  }, [user, postSignupDest]);

  const validateName = () => {
    if (!fullName.trim()) return t("auth.nameRequired");
    return undefined;
  };
  const validateEmail = () => {
    if (!email) return t("auth.emailRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return t("auth.emailInvalid");
    return undefined;
  };
  const validatePassword = () => {
    if (password.length < 8) return t("auth.passwordMin8");
    if (scorePassword(password) < 1) return t("auth.passwordWeak");
    return undefined;
  };

  const loginHref = publicAuthPath(
    "/login",
    locale,
    continueTo ? { redirect: continueTo } : undefined,
  );

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    const next = {
      fullName: validateName(),
      email: validateEmail(),
      password: validatePassword(),
      terms: acceptedTerms ? undefined : t("auth.agreeRequired"),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    inFlight.current = true;
    setLoading(true);
    if (continueTo) rememberAuthRedirect(continueTo);
    if (!turnstileReady) {
      toast.error(t("auth.turnstileRequired"));
      return;
    }
    try {
      await registerFn({
        data: {
          email,
          password,
          fullName: fullName.trim(),
          turnstileToken: turnstileToken ?? undefined,
        },
      });
      const { error: signInError } = await signIn(email, password);
      if (!signInError) return;
      toast.error(mapAuthErrorToPt(signInError.message));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      bumpTurnstile();
      if (shouldSignInAfterSignupError(message)) {
        const { error: signInError } = await signIn(email, password);
        if (!signInError) return;
        toast.error(AUTH_MSG_ALREADY_WRONG_PASSWORD);
        return;
      }
      toast.error(mapAuthErrorToPt(message));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={t("auth.signupTitle")}
      subtitle={t("auth.signupSubtitle")}
      formKicker={googleOn ? t("auth.signupFormKicker") : undefined}
      salesWhatsAppE164={salesWhatsAppE164}
      social={
        googleOn ? (
          <GoogleButton
            label={t("auth.googleSignup")}
            requireTurnstile={turnstileOn}
            turnstileToken={turnstileToken}
            onTurnstileMissing={() => toast.error(t("auth.turnstileRequired"))}
          />
        ) : undefined
      }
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
          {t("auth.hasAccount")}{" "}
          <a href={loginHref} style={{ color: "var(--brand-400)", fontWeight: 500 }}>
            {t("auth.enter")}
          </a>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="fullName" style={{ fontSize: 12 }}>
            {t("auth.fullName")}
          </Label>
          <Input
            ref={nameRef}
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, fullName: validateName() }))}
            placeholder={t("auth.placeholderName")}
            autoComplete="name"
            aria-invalid={!!errors.fullName}
          />
          {errors.fullName && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.fullName}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email" style={{ fontSize: 12 }}>
            {t("auth.email")}
          </Label>
          <Input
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
          <Label htmlFor="password" style={{ fontSize: 12 }}>
            {t("auth.password")}
          </Label>
          <PasswordInput
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, password: validatePassword() }))}
            placeholder={t("auth.placeholderPassword")}
            autoComplete="new-password"
            aria-invalid={!!errors.password}
          />
          <PasswordStrength value={password} />
          {errors.password && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.password}</p>
          )}
        </div>

        {turnstileOn ? (
          <TurnstileField
            onToken={onTurnstileToken}
            resetKey={turnstileResetKey}
            loadErrorMessage={t("auth.turnstileLoadFail")}
            domainErrorMessage={t("auth.turnstileDomainFail")}
            sitekeyErrorMessage={t("auth.turnstileKeyFail")}
          />
        ) : null}

        <label
          className="flex items-start"
          style={{ gap: 8, fontSize: 12, lineHeight: 1.45, color: "var(--text-muted)" }}
        >
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => {
              setAcceptedTerms(e.target.checked);
              setErrors((p) => ({ ...p, terms: undefined }));
            }}
            style={{ marginTop: 2 }}
          />
          <span>
            {t("auth.agreeBefore")}{" "}
            <Link to="/termos" style={{ color: "var(--brand-400)", fontWeight: 500 }}>
              {t("marketing.terms")}
            </Link>{" "}
            {t("auth.agreeAnd")}{" "}
            <Link to="/privacidade" style={{ color: "var(--brand-400)", fontWeight: 500 }}>
              {t("marketing.privacy")}
            </Link>.
          </span>
        </label>
        {errors.terms && <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.terms}</p>}

        <Button type="submit" className="w-full" disabled={loading || !turnstileReady}>
          {loading && <Loader2 size={14} className="animate-spin" />}
          {loading ? t("auth.creating") : t("auth.createCta")}
        </Button>
      </form>
    </AuthLayout>
  );
}

