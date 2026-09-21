import { describe, it, expect } from "vitest";
import {
  AUTH_MSG_ALREADY_WRONG_PASSWORD,
  AUTH_MSG_RATE_LIMIT,
  isAlreadyRegistered,
  isAuthRateLimit,
  mapAuthErrorToPt,
  shouldSignInAfterSignupError,
} from "@/lib/auth-errors";

describe("mapAuthErrorToPt", () => {
  it("traduz o rate limit de 12 segundos", () => {
    expect(
      mapAuthErrorToPt("For security purposes, you can only request this after 12 seconds."),
    ).toBe("Aguarde 12 segundos e tente de novo. Se a conta já foi criada, use Entrar.");
  });

  it("traduz rate limit sem número", () => {
    expect(mapAuthErrorToPt("Too many requests")).toBe(AUTH_MSG_RATE_LIMIT);
  });

  it("traduz already registered", () => {
    expect(mapAuthErrorToPt("User already registered")).toBe(AUTH_MSG_ALREADY_WRONG_PASSWORD);
  });

  it("mantém mensagem desconhecida", () => {
    expect(mapAuthErrorToPt("Invalid login credentials")).toBe("Invalid login credentials");
  });
});

describe("shouldSignInAfterSignupError", () => {
  it("tenta login se o e-mail já existe", () => {
    expect(shouldSignInAfterSignupError("User already registered")).toBe(true);
    expect(shouldSignInAfterSignupError("A user with this email address has already been registered")).toBe(
      true,
    );
    expect(shouldSignInAfterSignupError("Já existe um usuário com este e-mail.")).toBe(true);
  });

  it("não tenta login no rate limit — pede espera", () => {
    expect(
      shouldSignInAfterSignupError(
        "For security purposes, you can only request this after 12 seconds.",
      ),
    ).toBe(false);
    expect(isAuthRateLimit("For security purposes, you can only request this after 12 seconds.")).toBe(
      true,
    );
    expect(isAlreadyRegistered("User already registered")).toBe(true);
  });
});
