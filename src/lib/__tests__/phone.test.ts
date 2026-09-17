import { describe, it, expect } from "vitest";
import {
  applyPhoneAsYouType,
  formatPhoneForWorkspace,
  formatPhoneNational,
  isValidPhone,
  jidFromPhone,
  phoneCountry,
  phoneFromJid,
  phoneMatchVariants,
  phonePlaceholder,
  phonesMatch,
  phoneToWhatsapp,
  toE164,
} from "@/lib/phone";

describe("toE164", () => {
  it("aceita número nacional usando o país do negócio", () => {
    expect(toE164("11 99359-7968", "BR")).toBe("+5511993597968");
    expect(toE164("912345678", "PT")).toBe("+351912345678");
    expect(toE164("55 1234 5678", "MX")).toBe("+525512345678");
    expect(toE164("9 1234 5678", "CL")).toBe("+56912345678");
  });

  it("DDI explícito vence o país do negócio", () => {
    // Salão português com cliente brasileiro precisa funcionar.
    expect(toE164("+55 11 99359-7968", "PT")).toBe("+5511993597968");
    expect(toE164("0055 11 99359-7968", "PT")).toBe("+5511993597968");
  });

  it("recusa o que não dá para confiar em vez de inventar", () => {
    expect(toE164("123", "BR")).toBeNull();
    expect(toE164("", "BR")).toBeNull();
    expect(toE164(null, "BR")).toBeNull();
    expect(isValidPhone("11 99359-7968", "BR")).toBe(true);
    expect(isValidPhone("11 9935", "BR")).toBe(false);
  });

  it("número de fora não é mais rejeitado por não ser brasileiro", () => {
    // Era o bloqueio do modal de novo contato: só `+55` passava.
    expect(isValidPhone("+351 912 345 678", "BR")).toBe(true);
    expect(isValidPhone("+52 55 1234 5678", "BR")).toBe(true);
  });
});

describe("applyPhoneAsYouType", () => {
  it("formata uma vez e permite apagar", () => {
    let v = applyPhoneAsYouType("11993597968", "BR");
    expect(v).toContain("99359");
    v = applyPhoneAsYouType(v.slice(0, -1), "BR");
    expect(v.length).toBeLessThan(applyPhoneAsYouType("11993597968", "BR").length);
    expect(applyPhoneAsYouType("", "BR")).toBe("");
  });

  it("não quebra com formatação dupla no value", () => {
    const once = applyPhoneAsYouType("(11) 99359-796", "BR");
    const twice = applyPhoneAsYouType(once, "BR");
    expect(twice).toBe(once);
  });
});

describe("exibição", () => {
  it("nacional para o mesmo país, internacional para fora", () => {
    expect(formatPhoneForWorkspace("+5511993597968", "BR")).toBe("(11) 99359-7968");
    expect(formatPhoneForWorkspace("+351912345678", "BR")).toBe("+351 912 345 678");
    expect(formatPhoneForWorkspace("+351912345678", "PT")).toBe("912 345 678");
  });

  it("número inválido aparece cru em vez de virar vazio", () => {
    expect(formatPhoneNational("abc", "BR")).toBe("abc");
  });

  it("descobre o país do número", () => {
    expect(phoneCountry("+5511993597968")).toBe("BR");
    expect(phoneCountry("+351912345678")).toBe("PT");
  });

  it("placeholder segue o país", () => {
    expect(phonePlaceholder("BR")).toBe("(11) 96123-4567");
    expect(phonePlaceholder("PT")).toBe("912 345 678");
    // Cada país tem o exemplo dele — nada de máscara brasileira na Guatemala.
    expect(phonePlaceholder("GT")).not.toBe(phonePlaceholder("BR"));
  });
});

describe("casamento de contato", () => {
  it("nono dígito brasileiro casa nas duas formas", () => {
    // O JID do WhatsApp às vezes vem sem o 9 em celular antigo.
    expect(phonesMatch("+5511993597968", "+551193597968", "BR")).toBe(true);
    expect(phoneMatchVariants("+5511993597968")).toContain("+551193597968");
    expect(phoneMatchVariants("+551193597968")).toContain("+5511993597968");
  });

  it("não junta pessoas de países diferentes com final parecido", () => {
    // Era o bug do match por últimos 10 dígitos.
    expect(phonesMatch("+551155512345", "+5211155512345", "BR")).toBe(false);
  });

  it("fixo brasileiro não ganha nono dígito", () => {
    // DDD 11 + 3 como primeiro dígito é fixo; inventar um 9 criaria número falso.
    expect(phoneMatchVariants("+551132165498")).toEqual(["+551132165498"]);
  });

  it("número de outro país tem só uma forma", () => {
    expect(phoneMatchVariants("+351912345678")).toEqual(["+351912345678"]);
  });

  it("número inválido ainda casa consigo mesmo", () => {
    expect(phonesMatch("5511", "5511", "BR")).toBe(true);
  });
});

describe("WhatsApp", () => {
  it("JID vira E.164 e volta", () => {
    expect(phoneFromJid("5511993597968@s.whatsapp.net")).toBe("+5511993597968");
    expect(phoneFromJid("351912345678@s.whatsapp.net")).toBe("+351912345678");
    expect(jidFromPhone("+5511993597968")).toBe("5511993597968@s.whatsapp.net");
  });

  it("ignora sufixo de dispositivo no JID", () => {
    expect(phoneFromJid("5511993597968:12@s.whatsapp.net")).toBe("+5511993597968");
  });

  it("grupo não passa por telefone", () => {
    expect(phoneFromJid("123456@g.us")).toBeNull();
    expect(phoneFromJid("")).toBeNull();
  });

  it("envio manda dígitos sem o mais", () => {
    expect(phoneToWhatsapp("+5511993597968")).toBe("5511993597968");
    expect(phoneToWhatsapp("11 99359-7968", "BR")).toBe("5511993597968");
    // Era o `55${digits}` da confirmação de agendamento: número português
    // virava 55351… e a mensagem não chegava em ninguém.
    expect(phoneToWhatsapp("912345678", "PT")).toBe("351912345678");
  });
});
