import { describe, expect, it } from "vitest";
import { isWebpFile } from "@/lib/social-media-upload";

describe("isWebpFile", () => {
  it("reconhece mime image/webp", () => {
    expect(isWebpFile({ type: "image/webp", name: "foto.jpg" })).toBe(true);
  });

  it("reconhece extensão .webp mesmo com mime vazio", () => {
    expect(isWebpFile({ type: "", name: "antes-e-depois.jpg.webp" })).toBe(true);
  });

  it("não marca JPEG", () => {
    expect(isWebpFile({ type: "image/jpeg", name: "foto.jpg" })).toBe(false);
  });
});
