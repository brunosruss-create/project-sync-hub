import * as React from "react";
import { usePlatformBrand } from "@/hooks/use-platform-brand";
import { useTheme } from "@/hooks/use-theme";
import { themedBrandSrc } from "@/lib/brand-image-crop";
import type { PlatformBrand } from "@/lib/platform-brand.functions";

/** Mesmo Z do favicon: duas barras e o corte em duas peças, sem a haste do meio. */
export function StylizedZ({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 15 18"
      aria-hidden
      style={{ display: "block", flexShrink: 0 }}
    >
      <g fill="currentColor">
        <rect x="0" y="0" width="15" height="2.6" />
        <rect x="0" y="15.4" width="15" height="2.6" />
        <polygon points="12.4,2.5 15,2.5 9.2,8.2 6.6,8.2" />
        <polygon points="8,10 10.6,10 2.6,15.5 0,15.5" />
      </g>
    </svg>
  );
}

export function pickThemed(light: string | null, dark: string | null, theme: "light" | "dark") {
  return themedBrandSrc(light, dark, theme).src;
}

const FALLBACK_FAVICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%230a0a0a'/%3E%3Cg fill='%23c8c8c8' transform='translate(8.5,7)'%3E%3Crect x='0' y='0' width='15' height='2.6'/%3E%3Crect x='0' y='15.4' width='15' height='2.6'/%3E%3Cpolygon points='12.4,2.5 15,2.5 9.2,8.2 6.6,8.2'/%3E%3Cpolygon points='8,10 10.6,10 2.6,15.5 0,15.5'/%3E%3C/g%3E%3C/svg%3E";

/** Troca o favicon da aba pelo Z quadrado enviado no Super Admin. */
export function BrandFavicon() {
  const { brand } = usePlatformBrand();
  const { theme } = useTheme();
  const { src, invert } = themedBrandSrc(brand.markUrl, brand.markDarkUrl, theme);
  React.useEffect(() => {
    let cancelled = false;
    async function run() {
      const href = src
        ? invert
          ? await invertImageUrl(src).catch(() => src)
          : src
        : FALLBACK_FAVICON;
      if (cancelled) return;
      const apply = (rel: string) => {
        let link = document.querySelector<HTMLLinkElement>(`link[rel='${rel}']`);
        if (!link) {
          link = document.createElement("link");
          link.rel = rel;
          document.head.appendChild(link);
        }
        link.href = href;
        if (rel === "icon") link.type = src ? "image/png" : "image/svg+xml";
      };
      apply("icon");
      apply("apple-touch-icon");
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [src, invert]);
  return null;
}

async function invertImageUrl(url: string): Promise<string> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = "anonymous";
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("favicon"));
    el.src = url;
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || 32;
  canvas.height = img.naturalHeight || 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return url;
  ctx.filter = "invert(1)";
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function BrandMark({
  size = 26,
  forceTheme,
  brand: brandProp,
}: {
  size?: number;
  forceTheme?: "light" | "dark";
  brand?: PlatformBrand;
}) {
  const { brand: fromHook } = usePlatformBrand();
  const brand = brandProp ?? fromHook;
  const { theme: ctxTheme } = useTheme();
  const theme = forceTheme ?? ctxTheme;
  const { src, invert } = themedBrandSrc(
    brand.markUrl || brand.logoUrl,
    brand.markDarkUrl || brand.logoDarkUrl,
    theme,
  );
  if (src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        style={{
          width: size,
          height: size,
          objectFit: "contain",
          flexShrink: 0,
          display: "block",
          filter: invert ? "invert(1)" : undefined,
        }}
      />
    );
  }
  const icon = Math.round(size * 0.58);
  return (
    <span
      aria-hidden="true"
      className="inline-flex items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.22),
        background: theme === "dark" ? "#f4f4f4" : "#0a0a0a",
        color: theme === "dark" ? "#0a0a0a" : "#f4f4f4",
        flexShrink: 0,
      }}
    >
      <StylizedZ size={icon} />
    </span>
  );
}

/** Nome ao lado do selo (texto). O arquivo completo entra em BrandLockup. */
export function BrandWordmark({ height = 18, brand: brandProp }: { height?: number; brand?: PlatformBrand }) {
  const { brand: fromHook } = usePlatformBrand();
  const brand = brandProp ?? fromHook;
  return (
    <span
      aria-label="chatzen"
      style={{
        fontSize: height,
        fontWeight: 600,
        letterSpacing: "-0.03em",
        lineHeight: 1,
        color: "currentColor",
        fontFamily: brand.fontUrl
          ? "ChatzenBrand, ui-sans-serif, system-ui, sans-serif"
          : "ui-sans-serif, system-ui, -apple-system, Segoe UI, Inter, sans-serif",
        whiteSpace: "nowrap",
      }}
    >
      chatzen
    </span>
  );
}

/** Selo + nome, ou o arquivo único do Super Admin. */
export function BrandLockup({
  markSize = 26,
  wordHeight = 16,
  collapsed = false,
  forceTheme,
  brand: brandProp,
}: {
  markSize?: number;
  wordHeight?: number;
  collapsed?: boolean;
  forceTheme?: "light" | "dark";
  brand?: PlatformBrand;
}) {
  const { brand: fromHook } = usePlatformBrand();
  const brand = brandProp ?? fromHook;
  const { theme: ctxTheme } = useTheme();
  const theme = forceTheme ?? ctxTheme;
  if (collapsed) {
    return <BrandMark size={markSize} forceTheme={forceTheme} brand={brand} />;
  }
  const { src: logo, invert } = themedBrandSrc(brand.logoUrl, brand.logoDarkUrl, theme);
  if (logo) {
    const h = Math.max(markSize, wordHeight + 6);
    return (
      <img
        src={logo}
        alt="chatzen"
        style={{
          height: h,
          width: "auto",
          maxWidth: 200,
          maxHeight: h,
          objectFit: "contain",
          objectPosition: "left center",
          display: "block",
          filter: invert ? "invert(1)" : undefined,
        }}
      />
    );
  }
  return (
    <div className="flex items-center" style={{ gap: 8, color: "var(--text-primary)", minWidth: 0 }}>
      <BrandMark size={markSize} forceTheme={forceTheme} brand={brand} />
      <BrandWordmark height={wordHeight} brand={brand} />
    </div>
  );
}

export function BrandFontLoader() {
  const { brand } = usePlatformBrand();
  if (!brand.fontUrl) return null;
  const url = brand.fontUrl.split("?")[0] ?? brand.fontUrl;
  const format = url.endsWith(".woff")
    ? "woff"
    : url.endsWith(".otf")
      ? "opentype"
      : url.endsWith(".ttf")
        ? "truetype"
        : "woff2";
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `@font-face{font-family:ChatzenBrand;src:url("${brand.fontUrl}") format("${format}");font-display:swap;}`,
      }}
    />
  );
}

export const BRAND_NAME = "chatzen";
