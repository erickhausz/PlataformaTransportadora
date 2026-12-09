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

export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const user = await requirePermission("finance:read");
  const filter = parseFinanceFilter(await searchParams);
  const [t, tc, tm, maint, data, trucks] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("common"),
    getTranslations("maintenance"),
    getMaintenanceAlertCount(user.companyId),
    getDashboard(user.companyId, filter),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);
  const { kpis } = data;

  const tiles = [
    { label: t("revenue"), value: formatUsd(kpis.revenue), icon: CircleDollarSign },
    { label: t("expenses"), value: formatUsd(kpis.expenses), icon: TrendingDown },
    {
      label: t("netProfit"),
      value: formatUsd(kpis.netProfit),
      icon: TrendingUp,
      negative: kpis.netProfit < 0,
    },
    { label: t("netMargin"), value: formatPct(kpis.margin), icon: Percent, negative: kpis.margin < 0 },
    {
      label: t("cpm"),
      value: kpis.cpm === null ? "—" : `${formatRate(kpis.cpm)}${tc("perMile")}`,
      hint: kpis.cpm === null ? t("cpmNoMiles") : t("cpmHint", { miles: formatMiles(kpis.miles) }),
      icon: Gauge,
    },
  ];

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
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
            <CardContent className="grid gap-1 px-4">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <k.icon className="size-3.5" />
                {k.label}
              </p>
              <p className={cn("text-xl font-semibold tabular-nums sm:text-2xl", k.negative && "text-status-critical")}>{k.value}</p>
              {k.hint && <p className="text-xs text-muted-foreground">{k.hint}</p>}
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
