"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatPct, formatUsd, formatUsdCompact } from "@/lib/format";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChartCard } from "./chart-card";
import { ChartLegend } from "./legend";
import { ChartTooltip } from "./chart-tooltip";
import { intlLocale } from "@/i18n/config";

// Receita, despesa e lucro mantêm a mesma cor em todos os gráficos (cor segue a entidade).
const COLOR = { revenue: "var(--series-1)", expenses: "var(--series-2)", profit: "var(--series-3)" };
const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)", "var(--series-6)", "var(--series-7)", "var(--series-8)"];
const AXIS = { fontSize: 11, fill: "var(--chart-axis)" };

function useMonthLabel() {
  const locale = useLocale();
  const fmt = new Intl.DateTimeFormat(intlLocale(locale), { month: "short", year: "2-digit", timeZone: "UTC" });
  return (ym: string) => fmt.format(new Date(`${ym}-01T00:00:00Z`));
}

export function MonthlyChart({ data }: { data: { month: string; revenue: number; expenses: number; profit: number }[] }) {
  const t = useTranslations("dashboard");
  const monthLabel = useMonthLabel();
  const rows = data.map((d) => ({ ...d, label: monthLabel(d.month) }));
  const names = { revenue: t("revenue"), expenses: t("expenses"), profit: t("profit") };

  return (
    <ChartCard
      title={t("monthly")}
      description={t("monthlyDesc")}
      chart={
        <>
          <ChartLegend
            items={[
              { label: names.revenue, color: COLOR.revenue },
              { label: names.expenses, color: COLOR.expenses },
              { label: names.profit, color: COLOR.profit, shape: "line" },
            ]}
          />
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
                <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--chart-grid)" }} tick={AXIS} />
                <YAxis tickFormatter={(v) => formatUsdCompact(v)} tickLine={false} axisLine={false} tick={AXIS} width={56} />
                <ReferenceLine y={0} stroke="var(--chart-axis)" />
                <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip />} />
                <Bar dataKey="revenue" name={names.revenue} fill={COLOR.revenue} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="expenses" name={names.expenses} fill={COLOR.expenses} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Line
                  dataKey="profit"
                  name={names.profit}
                  type="monotone"
                  stroke={COLOR.profit}
                  strokeWidth={2}
                  dot={{ r: 4, fill: COLOR.profit, stroke: "var(--card)", strokeWidth: 2 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </>
      }
      table={
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("month")}</TableHead>
              <TableHead className="text-right">{names.revenue}</TableHead>
              <TableHead className="text-right">{names.expenses}</TableHead>
              <TableHead className="text-right">{names.profit}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.month}>
                <TableCell>{r.label}</TableCell>
                <TableCell className="text-right">{formatUsd(r.revenue)}</TableCell>
                <TableCell className="text-right">{formatUsd(r.expenses)}</TableCell>
                <TableCell className="text-right font-medium">{formatUsd(r.profit)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    />
  );
}

export function TruckRankingChart({
  data,
  overheadTotal,
}: {
  data: { id: string; unit: string; revenue: number; expenses: number; profit: number }[];
  overheadTotal: number;
}) {
  const t = useTranslations("dashboard");
  const names = { revenue: t("revenue"), expenses: t("expenses"), profit: t("profit") };
  const height = Math.max(200, data.length * 78);

  return (
    <ChartCard
      title={t("ranking")}
      description={t("rankingDesc")}
      chart={
        data.length === 0 ? (
          <Empty />
        ) : (
          <>
            <ChartLegend
              items={[
                { label: names.revenue, color: COLOR.revenue },
                { label: names.expenses, color: COLOR.expenses },
                { label: names.profit, color: COLOR.profit },
              ]}
            />
            <div style={{ height }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
                  <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
                  <XAxis type="number" tickFormatter={(v) => formatUsdCompact(v)} tickLine={false} axisLine={false} tick={AXIS} />
                  <YAxis type="category" dataKey="unit" tickLine={false} axisLine={false} tick={{ ...AXIS, fontSize: 12 }} width={56} />
                  <ReferenceLine x={0} stroke="var(--chart-axis)" />
                  <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.5 }} content={<ChartTooltip />} />
                  <Bar dataKey="revenue" name={names.revenue} fill={COLOR.revenue} radius={[0, 4, 4, 0]} maxBarSize={16} />
                  <Bar dataKey="expenses" name={names.expenses} fill={COLOR.expenses} radius={[0, 4, 4, 0]} maxBarSize={16} />
                  <Bar dataKey="profit" name={names.profit} fill={COLOR.profit} radius={[0, 4, 4, 0]} maxBarSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {overheadTotal > 0 && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("overhead")}: {formatUsd(overheadTotal)}
              </p>
            )}
          </>
        )
      }
      table={
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              <TableHead className="text-right">{names.revenue}</TableHead>
              <TableHead className="text-right">{names.expenses}</TableHead>
              <TableHead className="text-right">{names.profit}</TableHead>
              <TableHead className="text-right">%</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.unit}</TableCell>
                <TableCell className="text-right">{formatUsd(r.revenue)}</TableCell>
                <TableCell className="text-right">{formatUsd(r.expenses)}</TableCell>
                <TableCell className="text-right font-medium">{formatUsd(r.profit)}</TableCell>
                <TableCell className="text-right">{formatPct(r.revenue > 0 ? (r.profit / r.revenue) * 100 : 0)}</TableCell>
              </TableRow>
            ))}
            {overheadTotal > 0 && (
              <TableRow>
                <TableCell className="text-muted-foreground">{t("overhead")}</TableCell>
                <TableCell />
                <TableCell className="text-right">{formatUsd(overheadTotal)}</TableCell>
                <TableCell className="text-right">{formatUsd(-overheadTotal)}</TableCell>
                <TableCell />
              </TableRow>
            )}
          </TableBody>
        </Table>
      }
    />
  );
}

export function CategoryDonut({ data }: { data: { category: string; amount: number }[] }) {
  const t = useTranslations();
  const total = data.reduce((s, d) => s + d.amount, 0);
  const label = (c: string) => (c === "OTHER" ? t("dashboard.other") : t(`enums.category.${c}` as never));
  // Cor fixa por posição na ordem de magnitude; a fatia "Outros" fica em cinza neutro
  const rows = data.map((d, i) => ({
    name: label(d.category),
    value: d.amount,
    fill: d.category === "OTHER" ? "var(--muted-foreground)" : SERIES[i],
  }));

  return (
    <ChartCard
      title={t("dashboard.byCategory")}
      description={t("dashboard.byCategoryDesc")}
      chart={
        rows.length === 0 ? (
          <Empty />
        ) : (
          <div className="grid items-center gap-4 sm:grid-cols-[200px_1fr]">
            <div className="relative mx-auto size-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={rows}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={62}
                    outerRadius={96}
                    paddingAngle={1}
                    stroke="var(--card)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xs text-muted-foreground">{t("common.total")}</span>
                <span className="text-sm font-semibold tabular-nums">{formatUsdCompact(total)}</span>
              </div>
            </div>
            <ul className="grid gap-1.5 text-sm">
              {rows.map((r) => (
                <li key={r.name} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-sm" style={{ background: r.fill }} />
                    <span className="truncate">{r.name}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{formatPct(total > 0 ? (r.value / total) * 100 : 0)}</span>
                </li>
              ))}
            </ul>
          </div>
        )
      }
      table={
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("transactions.category")}</TableHead>
              <TableHead className="text-right">{t("incomeStatement.amount")}</TableHead>
              <TableHead className="text-right">{t("dashboard.share")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.name}>
                <TableCell>{r.name}</TableCell>
                <TableCell className="text-right">{formatUsd(r.value)}</TableCell>
                <TableCell className="text-right">{formatPct(total > 0 ? (r.value / total) * 100 : 0)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      }
    />
  );
}

function Empty() {
  const t = useTranslations("common");
  return <p className="py-10 text-center text-sm text-muted-foreground">{t("noData")}</p>;
}
