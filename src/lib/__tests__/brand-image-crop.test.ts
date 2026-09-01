import { describe, expect, it } from "vitest";
import { fitContainScale, initialBrandZoom, themedBrandSrc } from "../brand-image-crop";

describe("fitContainScale", () => {
  it("encaixa uma imagem larga na janela do logo", () => {
    expect(fitContainScale(2000, 400, 320, 56)).toBeCloseTo(0.14);
  });

  it("encaixa um ícone quadrado", () => {
    expect(fitContainScale(512, 512, 168, 168)).toBeCloseTo(168 / 512);
  });
});

describe("themedBrandSrc", () => {
  it("inverte no claro quando só existe o arquivo do escuro", () => {
    expect(themedBrandSrc(null, "https://cdn/logo-dark.png", "light")).toEqual({
      src: "https://cdn/logo-dark.png",
      invert: true,
    });
  });

  it("não inverte no escuro o arquivo branco", () => {
    expect(themedBrandSrc(null, "https://cdn/logo-dark.png", "dark")).toEqual({
      src: "https://cdn/logo-dark.png",
      invert: false,
    });
  });
});
