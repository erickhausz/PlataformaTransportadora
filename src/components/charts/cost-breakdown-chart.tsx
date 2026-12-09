"use client";

import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatUsd, formatUsdCompact } from "@/lib/format";
import { ChartTooltip } from "./chart-tooltip";

/**
 * Distribuição dos custos da viagem: barras horizontais ordenadas (magnitude de uma
 * única série, por isso uma cor só e sem legenda), com rótulo de valor e % no fim.
 */
export function CostBreakdownChart({ data, total }: { data: { label: string; amount: number }[]; total: number }) {
  const sorted = [...data].sort((a, b) => b.amount - a.amount);
  const height = Math.max(120, sorted.length * 34 + 16);

  return (
    <div style={{ height }} role="img" aria-label={sorted.map((d) => `${d.label}: ${formatUsd(d.amount)}`).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={sorted} layout="vertical" margin={{ top: 4, right: 96, bottom: 4, left: 4 }} barCategoryGap={6}>
          <XAxis type="number" hide domain={[0, "dataMax"]} />
          <YAxis
            type="category"
            dataKey="label"
            width={128}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
          />
          <Tooltip cursor={{ fill: "var(--muted)", opacity: 0.6 }} content={<ChartTooltip />} />
          <Bar dataKey="amount" name="USD" fill="var(--series-1)" radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false}>
            <LabelList
              dataKey="amount"
              position="right"
              className="fill-foreground"
              fontSize={12}
              formatter={(v: unknown) => {
                const n = Number(v);
                return `${formatUsdCompact(n)} · ${total > 0 ? Math.round((n / total) * 100) : 0}%`;
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
