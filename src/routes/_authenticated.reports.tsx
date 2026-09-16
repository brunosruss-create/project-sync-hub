import * as React from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useServerFn } from "@tanstack/react-start";
import { Download, BarChart3, Calendar, Tag, Users, Smile, Share2, Inbox } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
import { Card as UICard } from "@/components/ui/card";
import { notify } from "@/lib/notify";
import { toCsv, downloadCsv } from "@/lib/csv-export";
import { SkeletonCard } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import {
  getServiceReport,
  getAppointmentsReport,
  getServicesReport,
  getTeamReport,
  formatDuration,
  type Period,
  type ServiceReport,
  type AppointmentsReport,
  type ServicesReport,
  type TeamReport,
} from "@/features/reports/data";
import { getCsatDashboard, type CsatDashboard as CsatDashData } from "@/features/reports/csat-data";
import { CsatDashboard } from "@/features/reports/csat-dashboard";
import { ManagerOnly } from "@/components/manager-only";
import { getSocialNetworkReport, getInboxAnalyticsReport } from "@/lib/social-analytics.functions";
import { useLocale } from "@/i18n/locale-provider";
import type { MessageKey } from "@/i18n";

const searchSchema = z.object({
  period: fallback(z.enum(["today", "7d", "30d"]), "7d").default("7d"),
  tab: fallback(
    z.enum(["service", "appointments", "services", "team", "csat", "redes", "inbox"]),
    "service",
  ).default("service"),
});

export const Route = createFileRoute("/_authenticated/reports")({
  validateSearch: zodValidator(searchSchema),
  head: () => ({
    meta: [
      { title: "Relatórios | chatzen" },
      { name: "description", content: "Indicadores e relatórios analíticos do seu negócio." },
    ],
  }),
  component: () => (
    <ManagerOnly>
      <ReportsPage />
    </ManagerOnly>
  ),
});

const PERIODS = [
  { id: "today", labelKey: "reports.today" as const },
  { id: "7d", labelKey: "reports.last7" as const },
  { id: "30d", labelKey: "reports.last30" as const },
] as const;

const TABS = [
  { id: "service", labelKey: "reports.tabService" as const, icon: BarChart3 },
  { id: "appointments", labelKey: "reports.tabAppointments" as const, icon: Calendar },
  { id: "services", labelKey: "reports.tabServices" as const, icon: Tag },
  { id: "team", labelKey: "reports.tabTeam" as const, icon: Users },
  { id: "csat", labelKey: "reports.tabCsat" as const, icon: Smile },
  { id: "redes", labelKey: "reports.tabSocial" as const, icon: Share2 },
  { id: "inbox", labelKey: "reports.tabInbox" as const, icon: Inbox },
] as const;

type AnyReport = ServiceReport | AppointmentsReport | ServicesReport | TeamReport | CsatDashData;

function ReportsPage() {
  const { t, formatMoney } = useLocale();
  const { period, tab } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const socialFn = useServerFn(getSocialNetworkReport);
  const inboxFn = useServerFn(getInboxAnalyticsReport);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<AnyReport | null>(null);
  const [zernioReport, setZernioReport] = React.useState<any>(null);
  const [reportTab, setReportTab] = React.useState<typeof tab | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setZernioReport(null);
    const load = async () => {
      if (tab === "redes") {
        const r = await socialFn({ data: { period: period as Period } });
        if (!cancelled) {
          setZernioReport(r);
          setReport(null);
          setReportTab(tab);
        }
        return;
      }
      if (tab === "inbox") {
        const r = await inboxFn({ data: { period: period as Period } });
        if (!cancelled) {
          setZernioReport(r);
          setReport(null);
          setReportTab(tab);
        }
        return;
      }
      const fetcher: (p: Period) => Promise<unknown> =
        tab === "service"
          ? getServiceReport
          : tab === "appointments"
            ? (p) => getAppointmentsReport(p, formatMoney)
            : tab === "services"
              ? (p) => getServicesReport(p, formatMoney)
              : tab === "csat"
                ? getCsatDashboard
                : getTeamReport;
      const r = await fetcher(period as Period);
      if (!cancelled) {
        setReport(r as AnyReport);
        setZernioReport(null);
        setReportTab(tab);
      }
    };
    load()
      .catch((e) => {
        if (!cancelled) setError(e?.message ?? t("reports.loadFail"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, tab, socialFn, inboxFn, formatMoney]);

  const exportCsv = () => {
    const rows = (
      tab === "redes" || tab === "inbox" ? zernioReport?.exportRows : (report as any)?.exportRows
    ) as Array<Record<string, string | number>> | undefined;
    if (!rows || rows.length === 0) {
      notify.info(t("reports.exportNone"));
      return;
    }
    // Usa helper compartilhado (BOM UTF-8 + escapada RFC 4180). Antes esta
    // tela tinha uma implementação ad-hoc que quebrava acentos no Excel-BR.
    const csv = toCsv(rows);
    downloadCsv(`relatorio-${tab}-${period}`, csv);
    notify.success(t("reports.exported"));
  };

  return (
    <div className="flex flex-col" style={{ gap: 16 }}>
      <div className="flex flex-wrap items-center justify-between" style={{ gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            {t("reports.title")}
          </h1>
          <p style={{ marginTop: 2, fontSize: 12, color: "var(--text-muted)" }}>
            {t("reports.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
          <div
            className="flex items-center"
            style={{
              gap: 2,
              padding: 2,
              background: "var(--bg-overlay)",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border)",
            }}
          >
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate({ search: (prev) => ({ ...prev, period: p.id }) })}
                style={{
                  height: 26,
                  padding: "0 12px",
                  borderRadius: "var(--radius-pill)",
                  fontSize: 12,
                  fontWeight: 500,
                  background: period === p.id ? "var(--bg-surface)" : "transparent",
                  color: period === p.id ? "var(--text-primary)" : "var(--text-muted)",
                  border: period === p.id ? "1px solid var(--border)" : "1px solid transparent",
                }}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center"
            style={{
              gap: 6,
              height: 32,
              padding: "0 14px",
              borderRadius: "var(--radius-pill)",
              border: "1px solid var(--border-strong)",
              background: "transparent",
              color: "var(--text-primary)",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <Download size={14} />
            {t("common.exportCsv")}
          </button>
        </div>
      </div>

      <div
        className="flex"
        style={{ borderBottom: "1px solid var(--border)", gap: 4, overflowX: "auto" }}
        role="tablist"
      >
        {TABS.map((item) => {
          const active = tab === item.id;
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => navigate({ search: (prev) => ({ ...prev, tab: item.id }) })}
              className="inline-flex items-center"
              style={{
                gap: 6,
                height: 36,
                padding: "0 12px",
                background: "transparent",
                color: active ? "var(--brand-400)" : "var(--text-muted)",
                borderBottom: active ? "2px solid var(--brand-400)" : "2px solid transparent",
                fontSize: 13,
                fontWeight: 500,
                whiteSpace: "nowrap",
              }}
            >
              <Icon size={14} />
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>

      {error ? (
        <EmptyState title={t("common.loadError")} description={error} />
      ) : loading || reportTab !== tab ? (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))",
            gap: 12,
          }}
        >
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : tab === "redes" || tab === "inbox" ? (
        <ZernioReportTab tab={tab} report={zernioReport} />
      ) : !report ? (
        <EmptyState title={t("common.noData")} description={t("reports.tryOtherPeriod")} />
      ) : (
        <ReportTab tab={tab} report={report} />
      )}

      <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{t("reports.hint")}</p>
    </div>
  );
}

function syncLabel(
  iso: string | null | undefined,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  const min = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (min < 1) return t("reports.syncNow");
  return t("reports.syncAgo", { n: min });
}

function ZernioReportTab({ tab, report }: { tab: "redes" | "inbox"; report: any }) {
  const { t } = useLocale();
  if (!report)
    return <EmptyState title={t("common.noData")} description={t("reports.tryOtherPeriod")} />;
  const sync = syncLabel(report.syncedAt, t);
  if (tab === "redes") {
    if (report.empty || !report.overview) {
      return (
        <EmptyState
          title={t("reports.noSocial")}
          description={report.reason ?? t("reports.couldNotLoad")}
        />
      );
    }
    const ov = report.overview;
    return (
      <div className="flex flex-col" style={{ gap: 12 }}>
        {sync && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{sync}</p>}
        {report.reason && (
          <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{report.reason}</p>
        )}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
            gap: 10,
          }}
        >
          <Kpi title={t("reports.reach")} value={ov.reach} />
          <Kpi title={t("reports.impressions")} value={ov.impressions} />
          <Kpi title={t("reports.engagement")} value={ov.engagement} />
          <Kpi title={t("reports.posts")} value={ov.posts} />
        </div>
        {report.bestPost && (
          <UICard style={{ padding: 16 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{t("reports.bestPost")}</div>
            <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
              {report.bestPost.caption || t("reports.noText")}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              {t("reports.reachLikes", {
                reach: report.bestPost.reach,
                likes: report.bestPost.likes,
              })}
            </div>
          </UICard>
        )}
        <UICard style={{ padding: 16 }}>
          <SimpleTable
            cols={[
              t("reports.colPost"),
              t("reports.reach"),
              t("reports.impressions"),
              t("reports.colLikes"),
              t("reports.colComments"),
            ]}
            rows={(report.posts ?? []).map((p: any) => [
              p.caption || "—",
              p.reach,
              p.impressions,
              p.likes,
              p.comments,
            ])}
          />
        </UICard>
      </div>
    );
  }

  if (report.empty || !report.kpis) {
    return (
      <EmptyState
        title={t("reports.noInbox")}
        description={report.reason ?? t("reports.couldNotLoad")}
      />
    );
  }
  return (
    <div className="flex flex-col" style={{ gap: 12 }}>
      {sync && <p style={{ fontSize: 12, color: "var(--text-muted)" }}>{sync}</p>}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: 10,
        }}
      >
        <Kpi title={t("reports.inbound")} value={report.kpis.inbound} />
        <Kpi title={t("reports.outbound")} value={report.kpis.outbound} />
        <Kpi title={t("reports.conversations")} value={report.kpis.conversations} />
      </div>
      <UICard style={{ padding: 16 }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
          {t("reports.volumeByDay")}
        </div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={report.series}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="d" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
            <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
            <Tooltip
              contentStyle={{
                background: "var(--bg-surface)",
                border: "1px solid var(--border)",
                fontSize: 12,
              }}
            />
            <Bar dataKey="inbound" fill="var(--brand-400)" radius={[4, 4, 0, 0]} />
            <Bar dataKey="outbound" fill="var(--text-muted)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </UICard>
      {(report.byPlatform ?? []).length > 0 && (
        <UICard style={{ padding: 16 }}>
          <SimpleTable
            cols={[t("reports.colChannel"), t("reports.colVolume")]}
            rows={report.byPlatform.map((p: any) => [p.platform, p.count])}
          />
        </UICard>
      )}
    </div>
  );
}

function Kpi({ title, value }: { title: string; value: number }) {
  return (
    <UICard style={{ padding: 14 }}>
      <div style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase" }}>
        {title}
      </div>
      <div style={{ fontSize: 22, fontWeight: 600, marginTop: 4 }}>{value}</div>
    </UICard>
  );
}

function ReportTab({
  tab,
  report,
}: {
  tab: "service" | "appointments" | "services" | "team" | "csat" | "redes" | "inbox";
  report: AnyReport;
}) {
  const { t, formatMoney } = useLocale();
  if (tab === "service") {
    const r = report as ServiceReport;
    if (r.totalInbound === 0 && r.ranking.length === 0) {
      return (
        <EmptyState
          title={t("reports.noInboxPeriod")}
          description={t("reports.noInboxPeriodBody")}
        />
      );
    }
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
          gap: 12,
        }}
      >
        <ReportCard title={t("reports.volumeInbox")} span={2}>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={r.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="d" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border)",
                  fontSize: 12,
                }}
              />
              <Bar dataKey="v" fill="var(--brand-400)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ReportCard>

        <KpiCard
          label={t("reports.kpiTmr")}
          value={formatDuration(r.tmrSeconds)}
          delta={r.tmrDelta.label}
          good={r.tmrDelta.good}
        />
        <KpiCard
          label={t("reports.kpiResolution")}
          value={r.resolvedPct}
          delta={r.resolvedDelta.label}
          good={r.resolvedDelta.good}
        />

        {/* CSAT só aparece se houve pesquisa enviada no período — sem isso a
            tela ficaria com dois cards vazios para quem não usa a pesquisa. */}
        {r.csatSent > 0 && (
          <>
            <KpiCard
              label={t("reports.kpiCsat")}
              // "—" com amostra pequena é deliberado: média de 3 respostas é
              // ruído, e KPI ruidoso ensina o usuário a ignorar o painel.
              value={r.csatAvg === null ? "—" : r.csatAvg.toFixed(1)}
              delta={
                r.csatAvg === null
                  ? t(r.csatAnswered === 1 ? "reports.fewForAvg" : "reports.fewForAvgMany", {
                      n: r.csatAnswered,
                    })
                  : t(r.csatAnswered === 1 ? "reports.answersOne" : "reports.answersMany", {
                      n: r.csatAnswered,
                    })
              }
            />
            <KpiCard
              label={t("reports.surveyRate")}
              // É o teste de honestidade da média ao lado: 4,8 vindo de 3
              // respostas em 90 pesquisas não significa nada.
              value={`${Math.round((r.csatAnswered / r.csatSent) * 100)}%`}
              delta={t("reports.ofSent", { answered: r.csatAnswered, sent: r.csatSent })}
            />

            {r.csatAnswered > 0 && (
              <ReportCard title={t("reports.scoreDist")} span={2}>
                {/* A distribuição é o que gera ação: média 4,0 de tudo-4 é um
                    negócio; média 4,0 de metade-5 e metade-2 é outro. */}
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={r.csatDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="rating" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: "var(--text-muted)" }}
                      allowDecimals={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--bg-surface)",
                        border: "1px solid var(--border)",
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="var(--brand-400)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </ReportCard>
            )}
          </>
        )}

        <ReportCard title={t("reports.rankingAgent")} span={2}>
          {r.ranking.length === 0 ? (
            <EmptyState title={t("reports.noAgent")} description={t("reports.noAgentBody")} />
          ) : (
            <SimpleTable
              cols={[
                t("reports.colAgent"),
                t("reports.colInbox"),
                t("reports.colTmr"),
                t("reports.colResolved"),
              ]}
              rows={r.ranking.map((x) => [x.name, x.total, x.tmr, x.resolved])}
            />
          )}
        </ReportCard>
      </div>
    );
  }

  if (tab === "appointments") {
    const r = report as AppointmentsReport;
    if (r.total === 0) {
      return <EmptyState title={t("reports.noAppts")} description={t("reports.noApptsBody")} />;
    }
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
          gap: 12,
        }}
      >
        <ReportCard title={t("reports.apptsByDay")} span={2}>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={r.series}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="d" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
              <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} allowDecimals={false} />
              <Tooltip
                contentStyle={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border)",
                  fontSize: 12,
                }}
              />
              <Line
                type="monotone"
                dataKey="v"
                stroke="var(--brand-400)"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </ReportCard>

        <KpiCard
          label={t("reports.cancelRate")}
          value={r.cancelPct}
          delta={r.cancelDelta.label}
          good={!r.cancelDelta.good}
        />
        <KpiCard
          label={t("reports.noShowRate")}
          value={r.noShowPct}
          delta={r.noShowDelta.label}
          good={!r.noShowDelta.good}
        />
        <KpiCard
          label={t("reports.estRevenue")}
          value={formatMoney(r.revenueCents)}
          delta={r.revenueDelta.label}
          good={r.revenueDelta.good}
        />

        <ReportCard title={t("reports.topBooked")} span={2}>
          {r.topServices.length === 0 ? (
            <EmptyState title={t("reports.noServices")} description={t("reports.noServicesBody")} />
          ) : (
            <SimpleTable
              cols={[t("reports.colService"), t("reports.colAppts"), t("reports.colRevenue")]}
              rows={r.topServices.map((x) => [x.name, x.qty, x.revenue])}
            />
          )}
        </ReportCard>
      </div>
    );
  }

  if (tab === "csat") {
    return <CsatDashboard data={report as CsatDashData} />;
  }

  if (tab === "services") {
    const r = report as ServicesReport;
    if (r.total === 0) {
      return (
        <EmptyState title={t("reports.noCompleted")} description={t("reports.noCompletedBody")} />
      );
    }
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
          gap: 12,
        }}
      >
        <KpiCard
          label={t("reports.totalRevenue")}
          value={formatMoney(r.totalRevenueCents)}
          delta={r.revenueDelta.label}
          good={r.revenueDelta.good}
        />
        <KpiCard
          label={t("reports.avgTicket")}
          value={formatMoney(r.ticketCents)}
          delta={r.ticketDelta.label}
          good={r.ticketDelta.good}
        />
        <ReportCard title={t("reports.revenueByService")} span={2}>
          <SimpleTable
            cols={[
              t("reports.colService"),
              t("reports.colSales"),
              t("reports.colRevenue"),
              t("reports.avgTicket"),
            ]}
            rows={r.rows.map((x) => [x.name, x.qty, x.revenue, x.avg])}
          />
        </ReportCard>
      </div>
    );
  }

  const r = report as TeamReport;
  if (r.rows.length === 0) {
    return <EmptyState title={t("reports.noTeam")} description={t("reports.noTeamBody")} />;
  }
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))",
        gap: 12,
      }}
    >
      <ReportCard title={t("reports.productivity")} span={2}>
        <SimpleTable
          cols={[
            t("reports.colAgent"),
            t("reports.colInbox"),
            t("reports.colAvgTime"),
            t("reports.colResolved"),
          ]}
          rows={r.rows.map((x) => [x.name, x.total, x.tmr, x.resolved])}
        />
      </ReportCard>
    </div>
  );
}

/* -------------- Components -------------- */

function ReportCard({
  title,
  children,
  span = 1,
}: {
  title: string;
  children: React.ReactNode;
  span?: number;
}) {
  return (
    <UICard
      // O span precisa ser 1 no mobile. Com `span 2` fixo o grid é obrigado a
      // criar 2 trilhas de 320px mesmo num container de 327px — o card ocupava
      // as duas (419px) e vazava. Só volta a 2 colunas a partir de 640px.
      className={span > 1 ? "sm:col-span-2" : undefined}
      style={{
        padding: 16,
      }}
    >
      <h3 style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{title}</h3>
      {children}
    </UICard>
  );
}

function KpiCard({
  label,
  value,
  delta,
  good,
}: {
  label: string;
  value: string;
  delta: string;
  good?: boolean;
}) {
  return (
    <div
      style={{
        background: "var(--bg-surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-card)",
        padding: 16,
      }}
    >
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{value}</div>
      <div
        style={{
          marginTop: 6,
          fontSize: 11,
          fontWeight: 600,
          color: good ? "var(--success)" : "var(--danger)",
        }}
      >
        {delta}
      </div>
    </div>
  );
}

function SimpleTable({ cols, rows }: { cols: string[]; rows: Array<Array<string | number>> }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 480 }}>
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th
                key={c}
                style={{
                  textAlign: i === 0 ? "left" : "right",
                  padding: "8px 10px",
                  borderBottom: "1px solid var(--border)",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                }}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderTop: "1px solid var(--border)" }}>
              {r.map((cell, j) => (
                <td
                  key={j}
                  style={{
                    padding: "10px",
                    textAlign: j === 0 ? "left" : "right",
                    color: j === 0 ? "var(--text-primary)" : "var(--text-muted)",
                    fontWeight: j === 0 ? 500 : 400,
                  }}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
