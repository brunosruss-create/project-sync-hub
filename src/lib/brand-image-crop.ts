export type BrandCropKind = "logo" | "mark";

export const BRAND_CROP_VIEW = {
  logo: { width: 320, height: 56 },
  mark: { width: 168, height: 168 },
} as const;

export const BRAND_ZOOM_MAX = 24;

const EXPORT_PX = {
  logo: { width: 1280, height: 224 },
  mark: { width: 512, height: 512 },
} as const;

export function fitContainScale(natW: number, natH: number, viewW: number, viewH: number) {
  if (natW <= 0 || natH <= 0) return 1;
  return Math.min(viewW / natW, viewH / natH);
}

function assetPath(url: string | null) {
  if (!url) return "";
  return url.split("?")[0] ?? "";
}

/** Se só existe a versão branca (escuro), inverte no claro — e o contrário. */
export function themedBrandSrc(
  light: string | null,
  dark: string | null,
  theme: "light" | "dark",
): { src: string | null; invert: boolean } {
  const same = Boolean(light && dark && assetPath(light) === assetPath(dark));
  if (theme === "dark") {
    if (dark) return { src: dark, invert: false };
    if (light) return { src: light, invert: true };
    return { src: null, invert: false };
  }
  if (light && !same) return { src: light, invert: false };
  if (dark) return { src: dark, invert: true };
  if (light) return { src: light, invert: false };
  return { src: null, invert: false };
}

export function initialBrandZoom(
  kind: BrandCropKind,
  natW: number,
  natH: number,
  viewW: number,
  viewH: number,
) {
  const contain = fitContainScale(natW, natH, viewW, viewH);
  if (contain <= 0) return 1;
  if (kind === "logo") return 1;
  const cover = Math.max(viewW / natW, viewH / natH);
  return Math.min(BRAND_ZOOM_MAX, Math.max(1, cover / contain));
}

export function drawBrandCrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  opts: {
    viewW: number;
    viewH: number;
    zoom: number;
    panX: number;
    panY: number;
    invert: boolean;
    outW: number;
    outH: number;
  },
) {
  const { viewW, viewH, zoom, panX, panY, invert, outW, outH } = opts;
  const fit = fitContainScale(img.naturalWidth, img.naturalHeight, viewW, viewH);
  const display = fit * zoom;
  const scale = outW / viewW;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, outW, outH);
  ctx.scale(scale, scale);
  if (invert) {
    ctx.filter = "invert(1)";
  } else {
    ctx.filter = "none";
  }
  const dw = img.naturalWidth * display;
  const dh = img.naturalHeight * display;
  const dx = viewW / 2 + panX - dw / 2;
  const dy = viewH / 2 + panY - dh / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.filter = "none";
}

export async function exportBrandCrop(
  img: HTMLImageElement,
  kind: BrandCropKind,
  zoom: number,
  panX: number,
  panY: number,
  invert: boolean,
): Promise<Blob> {
  const view = BRAND_CROP_VIEW[kind];
  const outW = EXPORT_PX[kind].width;
  const outH = EXPORT_PX[kind].height;
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível.");
  drawBrandCrop(ctx, img, {
    viewW: view.width,
    viewH: view.height,
    zoom,
    panX,
    panY,
    invert,
    outW,
    outH,
  });
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Falha ao gerar PNG."))),
      "image/png",
    );
  });
  if (blob.size > 2_000_000) {
    throw new Error("Arquivo gerado acima de 2 MB. Diminua o zoom ou use um PNG menor.");
  }
  return blob;
}
