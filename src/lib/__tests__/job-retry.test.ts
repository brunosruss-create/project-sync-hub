import { describe, it, expect } from "vitest";
import {
  isRetryableHttpStatus,
  retryAfterMsFromHttp,
  httpStatusFromErrorMessage,
} from "@/lib/job-retry";

describe("isRetryableHttpStatus", () => {
  it("429, 500 e 503 são retentáveis", () => {
    expect(isRetryableHttpStatus(429)).toBe(true);
    expect(isRetryableHttpStatus(500)).toBe(true);
    expect(isRetryableHttpStatus(503)).toBe(true);
  });

  it("401 não é retentável", () => {
    expect(isRetryableHttpStatus(401)).toBe(false);
    expect(retryAfterMsFromHttp(401, "30")).toBeNull();
  });
});

describe("retryAfterMsFromHttp", () => {
  it("429 com Retry-After 30 usa 30s", () => {
    expect(retryAfterMsFromHttp(429, "30")).toBe(30_000);
  });

  it("sem header fica na faixa 20–60s", () => {
    const ms = retryAfterMsFromHttp(429, null);
    expect(ms).not.toBeNull();
    expect(ms!).toBeGreaterThanOrEqual(20_000);
    expect(ms!).toBeLessThanOrEqual(60_000);
  });

  it("Retry-After acima de 60s é teto", () => {
    expect(retryAfterMsFromHttp(503, "120")).toBe(60_000);
  });

  it("Retry-After abaixo de 20s sobe para o mínimo", () => {
    expect(retryAfterMsFromHttp(500, "5")).toBe(20_000);
  });
});

describe("httpStatusFromErrorMessage", () => {
  it("lê HTTP 429 da mensagem", () => {
    expect(httpStatusFromErrorMessage("HTTP 429")).toBe(429);
  });
});
