import { describe, expect, it } from "vitest";
import {
  ZERNIO_GRACE_DAYS,
  shouldDisconnectOnGraceRun,
  zernioActionForStatus,
} from "@/lib/billing-enforcement";

describe("zernioActionForStatus", () => {
  it("atraso agenda tolerância de 7 dias", () => {
    expect(ZERNIO_GRACE_DAYS).toBe(7);
    expect(zernioActionForStatus("past_due")).toBe("schedule_grace");
  });

  it("cancelado ou unpaid desconecta na hora", () => {
    expect(zernioActionForStatus("canceled")).toBe("disconnect_now");
    expect(zernioActionForStatus("unpaid")).toBe("disconnect_now");
    expect(zernioActionForStatus("incomplete_expired")).toBe("disconnect_now");
  });

  it("pago ou legado mantém e cancela grace", () => {
    expect(zernioActionForStatus("active")).toBe("cancel_grace");
    expect(zernioActionForStatus("trialing")).toBe("cancel_grace");
    expect(zernioActionForStatus("comped")).toBe("cancel_grace");
    expect(zernioActionForStatus(null)).toBe("cancel_grace");
    expect(zernioActionForStatus("")).toBe("cancel_grace");
  });
});

describe("shouldDisconnectOnGraceRun", () => {
  it("desconecta se ainda em atraso ou cancelado quando o job roda", () => {
    expect(shouldDisconnectOnGraceRun("past_due")).toBe(true);
    expect(shouldDisconnectOnGraceRun("canceled")).toBe(true);
    expect(shouldDisconnectOnGraceRun("unpaid")).toBe(true);
  });

  it("não desconecta se voltou a pagar antes do job rodar", () => {
    expect(shouldDisconnectOnGraceRun("active")).toBe(false);
    expect(shouldDisconnectOnGraceRun("comped")).toBe(false);
  });
});
