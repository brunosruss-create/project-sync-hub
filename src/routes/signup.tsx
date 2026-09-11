import * as React from "react";
import { createFileRoute } from "@tanstack/react-router";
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
import {
  goAfterAuthCheckingAdmin,
  rememberAuthRedirect,
  resolveAuthContinuePath,
} from "@/lib/auth-redirect";
import {
  AUTH_MSG_ALREADY_WRONG_PASSWORD,
  mapAuthErrorToPt,
  shouldSignInAfterSignupError,
} from "@/lib/auth-errors";
import { persistReferralFromSearch } from "@/lib/affiliate-commission";

export const Route = createFileRoute("/signup")({
  component: SignupPage,
});

function SignupPage() {
  const { signUp, signIn, user } = useAuth();
  const continueTo =
    typeof window === "undefined"
      ? null
      : resolveAuthContinuePath(new URLSearchParams(window.location.search));
  const nameRef = React.useRef<HTMLInputElement>(null);
  const inFlight = React.useRef(false);

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<{
    fullName?: string;
    email?: string;
    password?: string;
  }>({});
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    persistReferralFromSearch(new URLSearchParams(window.location.search));
    rememberAuthRedirect(continueTo);
  }, [continueTo]);

  React.useEffect(() => {
    nameRef.current?.focus();
  }, []);

  React.useEffect(() => {
    if (!user) return;
    void goAfterAuthCheckingAdmin(continueTo);
  }, [user, continueTo]);

  const validateName = () => {
    if (!fullName.trim()) return "Informe seu nome.";
    return undefined;
  };
  const validateEmail = () => {
    if (!email) return "Informe seu email.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Email inválido.";
    return undefined;
  };
  const validatePassword = () => {
    if (password.length < 8) return "A senha precisa ter pelo menos 8 caracteres.";
    if (scorePassword(password) < 1) return "Fortaleça a senha com letras e números.";
    return undefined;
  };

  const loginHref = continueTo
    ? `/login?redirect=${encodeURIComponent(continueTo)}`
    : "/login";

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    const next = {
      fullName: validateName(),
      email: validateEmail(),
      password: validatePassword(),
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    inFlight.current = true;
    setLoading(true);
    rememberAuthRedirect(continueTo);
    try {
      const { error } = await signUp(email, password, { fullName: fullName.trim() });
      if (!error) {
        toast.success("Conta criada. Se pedir confirmação, veja seu email.");
        return;
      }
      if (shouldSignInAfterSignupError(error.message)) {
        const { error: signInError } = await signIn(email, password);
        if (!signInError) return;
        toast.error(AUTH_MSG_ALREADY_WRONG_PASSWORD);
        return;
      }
      toast.error(mapAuthErrorToPt(error.message));
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Crie sua conta"
      subtitle="Depois disso vamos ao pagamento do plano escolhido."
      footer={
        <>
          Já tem conta?{" "}
          <a href={loginHref} style={{ color: "var(--brand-400)", fontWeight: 500 }}>
            Entrar
          </a>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-3" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="fullName" style={{ fontSize: 12 }}>
            Seu nome
          </Label>
          <Input
            ref={nameRef}
            id="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, fullName: validateName() }))}
            placeholder="Maria Silva"
            autoComplete="name"
            aria-invalid={!!errors.fullName}
          />
          {errors.fullName && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.fullName}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="email" style={{ fontSize: 12 }}>
            Email
          </Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, email: validateEmail() }))}
            placeholder="voce@empresa.com"
            autoComplete="email"
            aria-invalid={!!errors.email}
          />
          {errors.email && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.email}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="password" style={{ fontSize: 12 }}>
            Senha
          </Label>
          <PasswordInput
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setErrors((p) => ({ ...p, password: validatePassword() }))}
            placeholder="Mínimo 8 caracteres"
            autoComplete="new-password"
            aria-invalid={!!errors.password}
          />
          <PasswordStrength value={password} />
          {errors.password && (
            <p style={{ fontSize: 11, color: "var(--danger)" }}>{errors.password}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 size={14} className="animate-spin" />}
          {loading ? "Criando…" : "Criar conta"}
        </Button>
      </form>

      {isGoogleAuthEnabled() && (
        <>
          <div
            className="flex items-center"
            style={{
              gap: 12,
              margin: "20px 0",
              fontSize: 11,
              color: "var(--text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
            }}
          >
            <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
            ou
            <span style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>
          <GoogleButton label="Continuar com Google" />
        </>
      )}
    </AuthLayout>
  );
}
