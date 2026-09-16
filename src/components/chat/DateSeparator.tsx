import { useLocale } from "@/i18n/locale-provider";
import { localeToBcp47, parseUiLocale } from "@/i18n/locales";

export function DateSeparator({ date }: { date: Date }) {
  const { t, locale } = useLocale();
  const loc = parseUiLocale(locale);
  const bcp = localeToBcp47(loc);
  const today = new Date();
  const ymd = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  let label: string;
  if (ymd(date) === ymd(today)) {
    label = t("inbox.today");
  } else {
    const y = new Date(today);
    y.setDate(today.getDate() - 1);
    if (ymd(date) === ymd(y)) {
      label = t("inbox.yesterday");
    } else {
      const diffDays = (today.getTime() - date.getTime()) / 86_400_000;
      label =
        diffDays < 7
          ? date.toLocaleDateString(bcp, { weekday: "long" })
          : date.toLocaleDateString(bcp, { day: "2-digit", month: "2-digit", year: "numeric" });
    }
  }

  return (
    <div
      className="flex items-center"
      style={{ gap: 8, padding: "12px 0", alignSelf: "stretch" }}
    >
      <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
      <span
        style={{
          fontSize: 11,
          color: "var(--text-muted)",
          textTransform: "lowercase",
          padding: "2px 10px",
          background: "var(--bg-overlay)",
          borderRadius: "var(--radius-pill)",
        }}
      >
        {label}
      </span>
      <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
    </div>
  );
}
