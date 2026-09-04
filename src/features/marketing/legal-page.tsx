import * as React from "react";
import type { PlatformBrand } from "@/lib/platform-brand.functions";
import { LEGAL_ENTITY } from "@/features/marketing/legal-entity";
import { MarketingFooter, MarketingHeader } from "@/features/marketing/marketing-chrome";
import "@/features/marketing/marketing.css";

export function LegalPage({
  brand,
  title,
  children,
}: {
  brand?: PlatformBrand;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mkt-page">
      <MarketingHeader brand={brand} showNav={false} />
      <article className="mx-auto max-w-3xl" style={{ padding: "48px 24px 80px" }}>
        <h1 style={{ fontSize: 32, fontWeight: 600, letterSpacing: "-0.03em" }}>{title}</h1>
        <p style={{ marginTop: 8, fontSize: 13, color: "var(--mkt-muted)" }}>
          Última atualização: {LEGAL_ENTITY.updatedAt}
        </p>
        <div style={prose}>{children}</div>
      </article>
      <MarketingFooter brand={brand} />
    </div>
  );
}

const prose: React.CSSProperties = {
  marginTop: 28,
  fontSize: 15,
  lineHeight: 1.65,
  color: "var(--mkt-muted)",
};

export function LegalP({ children }: { children: React.ReactNode }) {
  return <p style={{ marginBottom: 14 }}>{children}</p>;
}

export function LegalH({ children }: { children: React.ReactNode }) {
  return (
    <h2
      style={{
        fontSize: 16,
        fontWeight: 600,
        color: "var(--mkt-copy)",
        margin: "28px 0 10px",
      }}
    >
      {children}
    </h2>
  );
}
