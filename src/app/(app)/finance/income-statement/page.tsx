import { getLocale, getTranslations } from "next-intl/server";
import { ArrowDownRight, ArrowUpRight, Download, Minus } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { db } from "@/lib/db";
import { parseFinanceFilter } from "@/lib/finance/period";
import { formatDate, formatMiles, formatPct, formatRate, formatUsd } from "@/lib/format";
import type { StatementRow } from "@/lib/finance/statement-rows";
import { cn } from "@/lib/utils";
import { getStatementView } from "@/server/queries/statement";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { FinanceFilters } from "@/components/finance/finance-filters";
import { PrintButton } from "@/components/finance/print-button";

export const metadata = { title: "Income Statement" };

/** Variação contra o período anterior: verde quando melhora, vermelho quando piora (custo subir é piorar). */
function Change({ value, polarity, className }: { value: number | null; polarity: 1 | -1; className?: string }) {
  if (value === null) return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  const good = value * polarity > 0;
  const Icon = value === 0 ? Minus : value > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-xs font-medium tabular-nums",
        value === 0 ? "text-muted-foreground" : good ? "text-status-good-ink" : "text-status-critical",
        className,
      )}
    >
      <Icon className="size-3.5" />
      {Math.abs(value).toFixed(1)}%
    </span>
  );
}

const SECTION_ACCENT: Record<StatementRow["section"], string> = {
  revenue: "border-l-[var(--series-1)]",
  direct: "border-l-[var(--series-2)]",
  operating: "border-l-[var(--series-7)]",
  gross: "border-l-[var(--series-3)]",
  net: "border-l-[var(--series-3)]",
};
const BAR_COLOR: Record<StatementRow["section"], string> = {
  revenue: "bg-[var(--series-1)]",
  direct: "bg-[var(--series-2)]",
  operating: "bg-[var(--series-7)]",
  gross: "bg-[var(--series-3)]",
  net: "bg-[var(--series-3)]",
};

export default async function IncomeStatementPage({ searchParams }: PageProps<"/finance/income-statement">) {
  const user = await requirePermission("finance:read");
  const sp = await searchParams;
  const filter = parseFinanceFilter(sp, "ytd");
  const locale = await getLocale();
  const [t, tc, view, trucks] = await Promise.all([
    getTranslations("incomeStatement"),
    getTranslations("common"),
    getStatementView(user.companyId, filter, locale),
    db.truck.findMany({ where: { companyId: user.companyId }, select: { id: true, unitNumber: true }, orderBy: { unitNumber: "asc" } }),
  ]);

  const csvQuery = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  csvQuery.set("period", filter.period);
  const { statement: s, previous: p } = view;
  const totalExpenses = s.totalDirect + s.totalOperating;
  const prevExpenses = p.totalDirect + p.totalOperating;
  const pct = (v: number) => (s.totalRevenue > 0 ? (v / s.totalRevenue) * 100 : 0);
  const change = (cur: number, before: number) => (before === 0 ? null : ((cur - before) / Math.abs(before)) * 100);

  const kpis = [
    { label: t("totalRevenue"), value: s.totalRevenue, sub: null, change: change(s.totalRevenue, p.totalRevenue), polarity: 1 as const },
    {
      label: t("grossProfit"),
      value: s.grossProfit,
      sub: t("marginOf", { pct: formatPct(pct(s.grossProfit)) }),
      change: change(s.grossProfit, p.grossProfit),
      polarity: 1 as const,
    },
    {
      label: t("totalOperating"),
      value: s.totalOperating,
      sub: t("ofRevenue", { pct: formatPct(pct(s.totalOperating)) }),
      change: change(s.totalOperating, p.totalOperating),
      polarity: -1 as const,
    },
    {
      label: t("netOperatingIncome"),
      value: s.netOperatingIncome,
      sub: t("marginOf", { pct: formatPct(pct(s.netOperatingIncome)) }),
      change: change(s.netOperatingIncome, p.netOperatingIncome),
      polarity: 1 as const,
      highlight: true,
    },
  ];

  // Composição de cada $1 de receita (cores fixas: custos diretos, operacionais, lucro)
  const composition = [
    { key: "direct", label: t("dollarDirect"), value: s.totalDirect, color: "var(--series-2)" },
    { key: "operating", label: t("dollarOperating"), value: s.totalOperating, color: "var(--series-7)" },
    { key: "profit", label: t("dollarProfit"), value: Math.max(0, s.netOperatingIncome), color: "var(--series-3)" },
  ];

  return (
    <>
      <div className="no-print">
        <PageHeader
          title={t("title")}
          description={t("subtitle")}
          actions={
            <>
              <Button variant="outline" asChild>
                <a href={`/api/export/income-statement?${csvQuery.toString()}`} download>
                  <Download /> {t("exportCsv")}
                </a>
              </Button>
              <PrintButton label={t("print")} />
            </>
          }
        />
        <FinanceFilters
          trucks={trucks}
          period={filter.period}
          from={filter.from}
          to={filter.to}
          truck={filter.truck}
          includeProjected={filter.includeProjected}
        />
      </div>

      <div className="print-full mx-auto grid max-w-5xl gap-4">
        {/* Cabeçalho contábil (aparece também na impressão) */}
        <div className="flex flex-col gap-1 rounded-xl border bg-card px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-lg font-semibold">{view.company.name}</p>
            <p className="text-xs text-muted-foreground">
              {[view.company.usdotNumber && `USDOT ${view.company.usdotNumber}`, view.company.mcNumber && `MC ${view.company.mcNumber}`]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <div className="text-sm sm:text-right">
            <p className="font-medium">
              {t("title")} · {view.scope}
            </p>
            <p className="text-muted-foreground">
              {view.periodLabel}
              <span className="block text-xs">{t("comparedTo", { period: view.previousLabel })}</span>
            </p>
            {filter.includeProjected && <p className="text-xs text-muted-foreground">{t("includesProjected")}</p>}
          </div>
        </div>

        {/* Indicadores principais */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {kpis.map((k) => (
            <Card key={k.label} className={cn("gap-1 py-4", k.highlight && (k.value >= 0 ? "border-status-good/40 bg-status-good/5" : "border-status-critical/40 bg-status-critical/5"))}>
              <CardContent className="grid gap-1 px-4">
                <p className="kpi-label text-[11px]">{k.label}</p>
                <p className={cn("text-xl font-semibold tabular-nums sm:text-2xl", k.value < 0 && "text-status-critical")}>{formatUsd(k.value)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  {k.sub && <span>{k.sub}</span>}
                  <Change value={k.change} polarity={k.polarity} />
                  <span>{t("vsPrevious")}</span>
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Para onde vai cada $1 de receita */}
        {s.totalRevenue > 0 && (
          <Card className="gap-3">
            <CardHeader>
              <CardTitle className="text-base">{t("whereDollarGoes")}</CardTitle>
              <CardDescription>{t("whereDollarGoesHint")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={composition.map((c) => `${c.label} ${formatPct(pct(c.value))}`).join(", ")}>
                {composition.map((c) =>
                  c.value > 0 ? <div key={c.key} style={{ width: `${pct(c.value)}%`, background: c.color }} className="h-full first:rounded-l-full last:rounded-r-full" /> : null,
                )}
              </div>
              <ul className="grid gap-2 text-sm sm:grid-cols-3">
                {composition.map((c) => (
                  <li key={c.key} className="grid min-w-0 gap-1 rounded-lg border-l-4 bg-muted/40 px-3 py-2" style={{ borderLeftColor: c.color }}>
                    <span className="truncate text-xs text-muted-foreground">{c.label}</span>
                    <span className="flex items-baseline gap-2 tabular-nums">
                      <span className="text-lg font-semibold">
                        {t("centsPerDollar", { cents: Math.round(pct(c.key === "profit" ? s.netOperatingIncome : c.value)) })}
                      </span>
                      <span className="text-xs text-muted-foreground">{formatUsd(c.key === "profit" ? s.netOperatingIncome : c.value)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}

        {/* Demonstração */}
        <Card className="py-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-[11px] tracking-wider text-muted-foreground uppercase">
                  <th className="px-4 py-2.5 text-left font-medium">{t("account")}</th>
                  <th className="px-3 py-2.5 text-right font-medium">{t("amount")}</th>
                  <th className="hidden w-40 px-3 py-2.5 text-left font-medium sm:table-cell">{t("pctOfRevenue")}</th>
                  <th className="hidden px-3 py-2.5 text-right font-medium md:table-cell">{t("previous")}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t("change")}</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r, i) => {
                  if (r.kind === "section") {
                    return (
                      <tr key={i}>
                        <td colSpan={5} className={cn("border-l-4 px-4 pt-5 pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase", SECTION_ACCENT[r.section])}>
                          {r.label}
                        </td>
                      </tr>
                    );
                  }
                  const isResult = r.kind === "result";
                  const negative = (r.amount ?? 0) < 0;
                  return (
                    <tr
                      key={i}
                      className={cn(
                        "border-l-4",
                        SECTION_ACCENT[r.section],
                        r.kind === "line" && "hover:bg-muted/40",
                        r.kind === "subtotal" && "border-t bg-muted/30 font-semibold",
                        isResult && "border-y-2 font-semibold",
                        isResult && (negative ? "bg-status-critical/10" : "bg-status-good/10"),
                      )}
                    >
                      <td className={cn("px-4 py-2", r.kind === "line" && "pl-8 text-muted-foreground", isResult && "py-3 text-base")}>{r.label}</td>
                      <td className={cn("px-3 py-2 text-right tabular-nums", isResult && "text-base", negative && "text-status-critical")}>{formatUsd(r.amount)}</td>
                      <td className="hidden px-3 py-2 sm:table-cell">
                        {r.pct !== null && (
                          <span className="flex items-center gap-2">
                            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                              <span className={cn("block h-full rounded-full", BAR_COLOR[r.section])} style={{ width: `${Math.min(100, Math.abs(r.pct))}%` }} />
                            </span>
                            <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">{formatPct(r.pct)}</span>
                          </span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2 text-right text-muted-foreground tabular-nums md:table-cell">{formatUsd(r.prevAmount)}</td>
                      <td className="px-4 py-2 text-right">
                        <Change value={r.change} polarity={r.polarity} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        {/* Indicadores por milha */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: t("milesDriven"), value: formatMiles(s.miles), prev: formatMiles(p.miles), ch: change(s.miles, p.miles), pol: 1 as const },
            {
              label: t("revenuePerMile"),
              value: s.miles > 0 ? `${formatRate(s.totalRevenue / s.miles)}${tc("perMile")}` : "—",
              prev: p.miles > 0 ? `${formatRate(p.totalRevenue / p.miles)}${tc("perMile")}` : "—",
              ch: s.miles > 0 && p.miles > 0 ? change(s.totalRevenue / s.miles, p.totalRevenue / p.miles) : null,
              pol: 1 as const,
            },
            {
              label: t("costPerMile"),
              value: s.miles > 0 ? `${formatRate(totalExpenses / s.miles)}${tc("perMile")}` : "—",
              prev: p.miles > 0 ? `${formatRate(prevExpenses / p.miles)}${tc("perMile")}` : "—",
              ch: s.miles > 0 && p.miles > 0 ? change(totalExpenses / s.miles, prevExpenses / p.miles) : null,
              pol: -1 as const,
            },
          ].map((m) => (
            <Card key={m.label} className="gap-1 py-3">
              <CardContent className="grid gap-0.5 px-4">
                <p className="kpi-label text-[11px]">{m.label}</p>
                <p className="font-semibold tabular-nums sm:text-lg">{m.value}</p>
                <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                  <Change value={m.ch} polarity={m.pol} /> {t("previousShort", { value: m.prev })}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="text-right text-xs text-muted-foreground">{t("generatedAt", { date: formatDate(new Date(), locale) })}</p>
      </div>
    </>
  );
}
