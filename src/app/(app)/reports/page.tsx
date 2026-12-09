import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowDown, ArrowUp, Award, Gauge, TrendingDown } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { parseFinanceFilter } from "@/lib/finance/period";
import { formatNumber, formatPct, formatRate, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AGING_BUCKETS, getPerformanceReports, getReceivablesAging, type PerformanceRow } from "@/server/queries/reports";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceFilters } from "@/components/finance/finance-filters";

export const metadata = { title: "Reports" };

const VIEWS = ["lanes", "brokers", "drivers", "aging"] as const;
type View = (typeof VIEWS)[number];
type SortKey = "label" | "loads" | "miles" | "deadheadPct" | "gross" | "rpm" | "profit" | "margin" | "profitPerMile";

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const user = await requirePermission("finance:read");
  const sp = await searchParams;
  const get = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : undefined);
  const filter = parseFinanceFilter(sp, "ytd");
  const view: View = (VIEWS as readonly string[]).includes(get("view") ?? "") ? (get("view") as View) : "lanes";
  const sort = (get("sort") as SortKey) ?? "profit";
  const dir = get("dir") === "asc" ? "asc" : "desc";

  const [t, tc, td, perf, aging, trucks] = await Promise.all([
    getTranslations("reports"),
    getTranslations("common"),
    getTranslations("enums.driverType"),
    getPerformanceReports(user.companyId, filter),
    view === "aging" ? getReceivablesAging(user.companyId) : null,
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);

  const href = (patch: Record<string, string | null>) => {
    const params = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    return `?${params.toString()}`;
  };

  const sorted = (rows: PerformanceRow[]) =>
    [...rows].sort((a, b) => {
      const va = a[sort] ?? 0;
      const vb = b[sort] ?? 0;
      const cmp = typeof va === "string" ? va.localeCompare(String(vb)) : (va as number) - (vb as number);
      return dir === "asc" ? cmp : -cmp;
    });

  /** Cabeçalho que ordena ao clicar (alterna asc/desc na mesma coluna). */
  const sortHead = ({ k, label, right = true, className }: { k: SortKey; label: string; right?: boolean; className?: string }) => {
    const active = sort === k;
    return (
      <th key={k} className={cn("px-3 py-2.5 font-medium whitespace-nowrap", right ? "text-right" : "text-left", className)}>
        <Link href={href({ sort: k, dir: active && dir === "desc" ? "asc" : "desc" })} scroll={false} className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}>
          {label}
          {active && (dir === "desc" ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
        </Link>
      </th>
    );
  };

  const maxProfit = (rows: PerformanceRow[]) => Math.max(1, ...rows.map((r) => Math.abs(r.profit)));
  const profitCell = (r: PerformanceRow, max: number) => (
    <td key="profit" className="px-3 py-2">
      <span className="flex items-center justify-end gap-2">
        <span className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-muted lg:block">
          <span className={cn("block h-full rounded-full", r.profit >= 0 ? "bg-[var(--series-3)]" : "bg-status-critical")} style={{ width: `${(Math.abs(r.profit) / max) * 100}%` }} />
        </span>
        <span className={cn("font-medium tabular-nums", r.profit < 0 && "text-status-critical")}>{formatUsd(r.profit)}</span>
      </span>
    </td>
  );

  const lanes = sorted(perf.lanes);
  const best = [...perf.lanes].sort((a, b) => b.profit - a.profit)[0];
  const bestRpm = [...perf.lanes].filter((l) => l.loads >= 2).sort((a, b) => b.rpm - a.rpm)[0];
  const worst = [...perf.lanes].sort((a, b) => a.margin - b.margin)[0];

  return (
    <>
      <PageHeader title={t("title")} description={t("subtitle")} />
      {view !== "aging" && (
        <FinanceFilters trucks={trucks} period={filter.period} from={filter.from} to={filter.to} truck={filter.truck} includeProjected={filter.includeProjected} />
      )}

      <nav className="mb-4 inline-flex w-full rounded-lg bg-muted p-1 sm:w-auto" aria-label={t("title")}>
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={href({ view: v === "lanes" ? null : v, sort: null, dir: null })}
            scroll={false}
            aria-current={view === v ? "page" : undefined}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-center text-sm font-medium whitespace-nowrap transition-colors sm:flex-none",
              view === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`views.${v}`)}
          </Link>
        ))}
      </nav>

      {view === "lanes" && (
        <>
          {best && (
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              {[
                { icon: Award, label: t("bestLane"), row: best, value: formatUsd(best.profit), sub: t("loadsMargin", { loads: best.loads, margin: formatPct(best.margin) }) },
                bestRpm && { icon: Gauge, label: t("bestRpm"), row: bestRpm, value: `${formatRate(bestRpm.rpm)}${tc("perMile")}`, sub: t("loadsMargin", { loads: bestRpm.loads, margin: formatPct(bestRpm.margin) }) },
                worst && { icon: TrendingDown, label: t("worstLane"), row: worst, value: formatPct(worst.margin), sub: t("loadsProfit", { loads: worst.loads, profit: formatUsd(worst.profit) }), bad: true },
              ]
                .filter(Boolean)
                .map((c) => {
                  const card = c as { icon: typeof Award; label: string; row: PerformanceRow; value: string; sub: string; bad?: boolean };
                  return (
                    <Card key={card.label} className="gap-1 py-4">
                      <CardContent className="grid gap-1 px-4">
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <card.icon className="size-3.5" /> {card.label}
                        </p>
                        <p className="truncate text-sm font-medium" title={card.row.label}>
                          {card.row.label}
                        </p>
                        <p className={cn("text-xl font-semibold tabular-nums", card.bad && card.row.margin < 0 && "text-status-critical")}>{card.value}</p>
                        <p className="text-xs text-muted-foreground">{card.sub}</p>
                      </CardContent>
                    </Card>
                  );
                })}
            </div>
          )}
          <ReportCard title={t("views.lanes")} description={t("lanesHint", { loads: perf.loads })} empty={lanes.length === 0} emptyText={t("empty")}>
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                {sortHead({ k: "label", label: t("lane"), right: false, className: "px-4" })}
                {sortHead({ k: "loads", label: t("loads") })}
                {sortHead({ k: "miles", label: t("miles"), className: "hidden md:table-cell" })}
                {sortHead({ k: "deadheadPct", label: t("deadhead"), className: "hidden lg:table-cell" })}
                {sortHead({ k: "gross", label: t("gross") })}
                {sortHead({ k: "rpm", label: "RPM", className: "hidden sm:table-cell" })}
                {sortHead({ k: "profit", label: t("profit") })}
                {sortHead({ k: "margin", label: t("margin") })}
                {sortHead({ k: "profitPerMile", label: t("profitPerMile"), className: "hidden xl:table-cell" })}
              </tr>
            </thead>
            <tbody>
              {lanes.map((r) => (
                <tr key={r.key} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-4 py-2 font-medium">{r.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.loads}</td>
                  <td className="hidden px-3 py-2 text-right tabular-nums md:table-cell">{formatNumber(r.miles)}</td>
                  <td className={cn("hidden px-3 py-2 text-right tabular-nums lg:table-cell", r.deadheadPct > 15 && "text-status-critical")}>{formatPct(r.deadheadPct)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatUsd(r.gross)}</td>
                  <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{formatRate(r.rpm)}</td>
                  {profitCell(r, maxProfit(lanes))}
                  <td className={cn("px-3 py-2 text-right tabular-nums", r.margin < 0 && "text-status-critical")}>{formatPct(r.margin)}</td>
                  <td className="hidden px-3 py-2 text-right tabular-nums xl:table-cell">{formatRate(r.profitPerMile)}</td>
                </tr>
              ))}
            </tbody>
          </ReportCard>
        </>
      )}

      {view === "brokers" && (
        <ReportCard title={t("views.brokers")} description={t("brokersHint")} empty={perf.brokers.length === 0} emptyText={t("empty")}>
          <thead>
            <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
              {sortHead({ k: "label", label: t("broker"), right: false, className: "px-4" })}
              {sortHead({ k: "loads", label: t("loads") })}
              {sortHead({ k: "gross", label: t("gross") })}
              {sortHead({ k: "rpm", label: "RPM", className: "hidden sm:table-cell" })}
              {sortHead({ k: "profit", label: t("profit") })}
              {sortHead({ k: "margin", label: t("margin"), className: "hidden md:table-cell" })}
              <th className="px-3 py-2.5 text-right font-medium">{t("daysToPay")}</th>
              <th className="hidden px-3 py-2.5 text-right font-medium lg:table-cell">{t("openAmount")}</th>
            </tr>
          </thead>
          <tbody>
            {sorted(perf.brokers).map((r) => (
              <tr key={r.key} className="border-b last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2 font-medium">{r.label}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.loads}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatUsd(r.gross)}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{formatRate(r.rpm)}</td>
                {profitCell(r, maxProfit(perf.brokers))}
                <td className={cn("hidden px-3 py-2 text-right tabular-nums md:table-cell", r.margin < 0 && "text-status-critical")}>{formatPct(r.margin)}</td>
                <td className={cn("px-3 py-2 text-right tabular-nums", (r.extra?.daysToPay ?? 0) > 35 && "text-status-critical")}>
                  {r.extra?.daysToPay != null ? t("daysValue", { days: r.extra.daysToPay }) : "—"}
                </td>
                <td className="hidden px-3 py-2 text-right tabular-nums lg:table-cell">
                  {formatUsd(r.extra?.open ?? 0)}
                  {(r.extra?.overdue ?? 0) > 0 && <span className="block text-xs text-status-critical">{t("overdueValue", { amount: formatUsd(r.extra?.overdue ?? 0) })}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </ReportCard>
      )}

      {view === "drivers" && (
        <ReportCard title={t("views.drivers")} description={t("driversHint")} empty={perf.drivers.length === 0} emptyText={t("empty")}>
          <thead>
            <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
              {sortHead({ k: "label", label: t("driver"), right: false, className: "px-4" })}
              {sortHead({ k: "loads", label: t("loads") })}
              {sortHead({ k: "miles", label: t("miles"), className: "hidden sm:table-cell" })}
              {sortHead({ k: "gross", label: t("gross") })}
              <th className="hidden px-3 py-2.5 text-right font-medium md:table-cell">{t("driverPay")}</th>
              {sortHead({ k: "profit", label: t("profit") })}
              {sortHead({ k: "profitPerMile", label: t("profitPerMile"), className: "hidden lg:table-cell" })}
            </tr>
          </thead>
          <tbody>
            {sorted(perf.drivers).map((r) => (
              <tr key={r.key} className="border-b last:border-0 hover:bg-muted/40">
                <td className="px-4 py-2">
                  <span className="font-medium">{r.label}</span>
                  {r.sublabel && <span className="block text-xs text-muted-foreground">{td(r.sublabel as "COMPANY_DRIVER" | "OWNER_OPERATOR")}</span>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{r.loads}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums sm:table-cell">{formatNumber(r.miles)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatUsd(r.gross)}</td>
                <td className="hidden px-3 py-2 text-right tabular-nums md:table-cell">
                  {formatUsd(r.extra?.pay ?? 0)}
                  <span className="block text-xs text-muted-foreground">{t("ofGross", { pct: formatPct(r.extra?.payPct ?? 0) })}</span>
                </td>
                {profitCell(r, maxProfit(perf.drivers))}
                <td className="hidden px-3 py-2 text-right tabular-nums lg:table-cell">{formatRate(r.profitPerMile)}</td>
              </tr>
            ))}
          </tbody>
        </ReportCard>
      )}

      {view === "aging" && aging && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[...AGING_BUCKETS, "total" as const].map((b) => (
              <Card key={b} className={cn("gap-1 py-3", b === "total" && "bg-muted/50")}>
                <CardContent className="grid gap-0.5 px-4">
                  <p className="text-xs text-muted-foreground">{t(`aging.${b}`)}</p>
                  <p className={cn("font-semibold tabular-nums sm:text-lg", b !== "current" && b !== "total" && (aging.totals[b] ?? 0) > 0 && "text-status-critical")}>
                    {formatUsd(b === "total" ? aging.total : aging.totals[b])}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <ReportCard title={t("views.aging")} description={t("agingHint")} empty={aging.rows.length === 0} emptyText={t("agingEmpty")}>
            <thead>
              <tr className="border-b bg-muted/40 text-xs text-muted-foreground">
                <th className="px-4 py-2.5 text-left font-medium">{t("broker")}</th>
                {AGING_BUCKETS.map((b) => (
                  <th key={b} className={cn("px-3 py-2.5 text-right font-medium", b !== "current" && "hidden sm:table-cell")}>
                    {t(`aging.${b}`)}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right font-medium">{t("aging.total")}</th>
              </tr>
            </thead>
            <tbody>
              {aging.rows.map((r) => (
                <tr key={r.name} className="border-b last:border-0 hover:bg-muted/40">
                  <td className="px-4 py-2 font-medium">{r.name}</td>
                  {AGING_BUCKETS.map((b) => (
                    <td key={b} className={cn("px-3 py-2 text-right tabular-nums", b !== "current" && "hidden sm:table-cell", b !== "current" && r[b] > 0 && "text-status-critical", r[b] === 0 && "text-muted-foreground")}>
                      {r[b] === 0 ? "—" : formatUsd(r[b])}
                    </td>
                  ))}
                  <td className="px-4 py-2 text-right font-semibold tabular-nums">{formatUsd(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </ReportCard>
        </>
      )}
    </>
  );
}

function ReportCard({
  title,
  description,
  empty,
  emptyText,
  children,
}: {
  title: string;
  description?: string;
  empty: boolean;
  emptyText: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="gap-0 pb-0">
      <CardHeader className="pb-4">
        <CardTitle className="text-base">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      {empty ? (
        <CardContent>
          <p className="py-8 text-center text-sm text-muted-foreground">{emptyText}</p>
        </CardContent>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">{children}</table>
        </div>
      )}
    </Card>
  );
}
