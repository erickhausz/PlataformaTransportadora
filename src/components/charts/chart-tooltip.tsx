"use client";

import type { TooltipContentProps } from "recharts";
import { formatUsd } from "@/lib/format";

/**
 * Tooltip padrão dos gráficos: superfície do tema, valores em tinta de texto
 * (nunca na cor da série) e um marcador colorido carregando a identidade.
 */
export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
}: Partial<TooltipContentProps<number, string>> & { labelFormatter?: (label: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-44 rounded-xl border border-white/10 bg-zinc-900/95 px-3 py-2.5 text-xs text-zinc-50 shadow-xl backdrop-blur">
      {label !== undefined && label !== "" && (
        <p className="mb-1.5 font-semibold text-white">{labelFormatter ? labelFormatter(String(label)) : String(label)}</p>
      )}
      <ul className="grid gap-1">
        {payload.map((p) => (
          <li key={String(p.dataKey ?? p.name)} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-zinc-400">
              <span className="size-2.5 rounded-sm" style={{ background: (p.payload?.fill as string) ?? p.color }} />
              {p.name}
            </span>
            <span className="font-medium tabular-nums">{formatUsd(p.value as number)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
