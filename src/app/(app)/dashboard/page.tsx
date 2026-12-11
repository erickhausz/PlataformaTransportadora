import { getTranslations } from "next-intl/server";
import { CircleDollarSign, Gauge, Percent, TrendingDown, TrendingUp, Wrench } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { parseFinanceFilter } from "@/lib/finance/period";
import { formatMiles, formatPct, formatRate, formatUsd } from "@/lib/format";
import Link from "next/link";
import { getDashboard } from "@/server/queries/finance";
import { getMaintenanceAlertCount } from "@/server/queries/maintenance";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceFilters } from "@/components/finance/finance-filters";
import { CategoryDonut, MonthlyChart, TruckRankingChart } from "@/components/charts/dashboard-charts";
import { ComplianceBanner } from "@/components/compliance/compliance-banner";
import { listComplianceAlerts } from "@/server/queries/compliance";
import { can } from "@/lib/permissions";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requirePermission("finance:read");
  const filter = parseFinanceFilter(await searchParams);
  const [t, tc, tm, maint, data, trucks, compliance] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("common"),
    getTranslations("maintenance"),
    getMaintenanceAlertCount(user.companyId),
    getDashboard(user.companyId, filter),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
    listComplianceAlerts(user.companyId),
  ]);
  const { kpis } = data;

  const tiles = [
    { label: t("revenue"), value: formatUsd(kpis.revenue), icon: CircleDollarSign, tone: "brand" as const },
    { label: t("expenses"), value: formatUsd(kpis.expenses), icon: TrendingDown, tone: "neutral" as const },
    {
      label: t("netProfit"),
      value: formatUsd(kpis.netProfit),
      icon: TrendingUp,
      negative: kpis.netProfit < 0,
      tone: kpis.netProfit < 0 ? ("bad" as const) : ("good" as const),
    },
    {
      label: t("netMargin"),
      value: formatPct(kpis.margin),
      icon: Percent,
      negative: kpis.margin < 0,
      tone: kpis.margin < 0 ? ("bad" as const) : kpis.margin < 10 ? ("warn" as const) : ("good" as const),
      // Micro-indicador: barra da margem até 30% (acima disso enche)
      meter: Math.max(0, Math.min(1, kpis.margin / 30)),
    },
    {
      label: t("cpm"),
      value: kpis.cpm === null ? "—" : `${formatRate(kpis.cpm)}${tc("perMile")}`,
      hint: kpis.cpm === null ? t("cpmNoMiles") : t("cpmHint", { miles: formatMiles(kpis.miles) }),
      icon: Gauge,
      tone: "neutral" as const,
    },
  ];
  const TONE = {
    brand: "bg-primary/10 text-primary",
    neutral: "bg-muted text-muted-foreground",
    good: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    warn: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    bad: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  } as const;

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <ComplianceBanner items={compliance} canWrite={can(user.role, "fleet:write")} />
      <FinanceFilters
        trucks={trucks}
        period={filter.period}
        from={filter.from}
        to={filter.to}
        truck={filter.truck}
        includeProjected={filter.includeProjected}
      />

      {(maint.overdue > 0 || maint.dueSoon > 0) && (
        <Link
          href="/maintenance"
          className={cn(
            "mb-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm transition-colors hover:bg-muted/50",
            maint.overdue > 0 ? "border-status-critical/40 bg-status-critical/5" : "border-status-warning/50 bg-status-warning/10",
          )}
        >
          <span className="flex items-center gap-2 font-medium">
            <Wrench className={cn("size-4", maint.overdue > 0 ? "text-status-critical" : "text-status-warning")} />
            {tm("dashboardAlert", { overdue: maint.overdue, dueSoon: maint.dueSoon, both: maint.overdue > 0 && maint.dueSoon > 0 ? "yes" : "no" })}
          </span>
          <span className="text-primary">{tm("dashboardAlertCta")} →</span>
        </Link>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((k, i) => (
          <Card key={k.label} className={cn("gap-1 py-4", i === 4 && "col-span-2 lg:col-span-1")}>
            <CardContent className="grid gap-2 px-4">
              <div className="flex items-center justify-between gap-2">
                <p className="kpi-label truncate text-[11px]">{k.label}</p>
                <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-lg", TONE[k.tone])}>
                  <k.icon className="size-3.5" />
                </span>
              </div>
              <p className={cn("text-2xl font-bold tracking-tight tabular-nums", k.negative && "text-status-critical")}>{k.value}</p>
              {"meter" in k && k.meter !== undefined ? (
                <div className="h-1 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full", k.negative ? "bg-rose-500" : k.tone === "warn" ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${Math.round(k.meter * 100)}%` }} />
                </div>
              ) : (
                k.hint && <p className="text-xs text-muted-foreground">{k.hint}</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="xl:col-span-2">
          <MonthlyChart data={data.monthly} />
        </div>
        <TruckRankingChart data={data.ranking} overheadTotal={data.overheadTotal} />
        <CategoryDonut data={data.byCategory} />
      </div>
    </>
  );
}
