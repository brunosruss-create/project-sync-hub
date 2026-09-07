import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { UpgradeNeed } from "@/lib/plan-upgrade";
import { upgradeNeedCopy } from "@/lib/plan-upgrade";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";

export function UpgradeCta({
  need,
  label = "Ver planos",
}: {
  need?: UpgradeNeed;
  label?: string;
}) {
  const { isSuperAdmin } = useIsSuperAdmin();
  if (isSuperAdmin) return null;
  return (
    <Link
      to="/settings/plano"
      search={need ? { need } : undefined}
      style={{
        fontSize: 13,
        fontWeight: 500,
        color: "var(--brand-400)",
        textDecoration: "none",
      }}
    >
      {label}
    </Link>
  );
}

export function UpgradePrompt({
  need,
  extra,
}: {
  need: UpgradeNeed;
  extra?: ReactNode;
}) {
  const { isSuperAdmin } = useIsSuperAdmin();
  if (isSuperAdmin) return extra ?? null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 520 }}>
      <p style={{ fontSize: 14, color: "var(--text-muted)", margin: 0 }}>{upgradeNeedCopy(need)}</p>
      <div>
        <UpgradeCta need={need} />
      </div>
      {extra}
    </div>
  );
}
