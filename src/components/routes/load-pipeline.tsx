"use client";

import { useTranslations } from "next-intl";
import { Check, FileSignature, FileText, Package, Receipt, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export type PipelineState = { RATE_CON: boolean; BOL: boolean; POD: boolean; INVOICE: boolean; PAID: boolean };
const STEPS = [
  { key: "RATE_CON", icon: FileText },
  { key: "BOL", icon: Package },
  { key: "POD", icon: FileSignature },
  { key: "INVOICE", icon: Receipt },
  { key: "PAID", icon: Wallet },
] as const;

/**
 * Ciclo da carga: Rate Con → BOL → POD assinado → Fatura → Pago.
 * Verde = feito; cinza = pendente. `compact` vira uma fileira de pontos para tabelas.
 */
export function LoadPipeline({ state, compact = false }: { state: PipelineState; compact?: boolean }) {
  const t = useTranslations("pipeline");
  const done = STEPS.filter((s) => state[s.key]).length;

  if (compact) {
    return (
      <div className="flex items-center gap-1" title={STEPS.map((s) => `${t(s.key)}: ${state[s.key] ? "✓" : "—"}`).join("\n")} aria-label={t("progress", { done, total: STEPS.length })}>
        {STEPS.map((s, i) => (
          <span key={s.key} className="flex items-center gap-1">
            <span className={cn("size-2 rounded-full", state[s.key] ? "bg-status-good" : "bg-muted-foreground/25")} />
            {i < STEPS.length - 1 && <span className={cn("h-px w-2", state[s.key] && state[STEPS[i + 1].key] ? "bg-status-good" : "bg-border")} />}
          </span>
        ))}
      </div>
    );
  }

  return (
    <ol className="flex items-start" aria-label={t("progress", { done, total: STEPS.length })}>
      {STEPS.map((s, i) => {
        const ok = state[s.key];
        const Icon = s.icon;
        return (
          <li key={s.key} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
            {i > 0 && <span className={cn("absolute top-4 right-1/2 h-0.5 w-full -translate-x-4", ok && state[STEPS[i - 1].key] ? "bg-status-good" : "bg-border")} aria-hidden />}
            <span
              className={cn(
                "relative z-10 flex size-8 items-center justify-center rounded-full border-2 bg-card",
                ok ? "border-status-good bg-status-good text-white" : "border-border text-muted-foreground",
              )}
            >
              {ok ? <Check className="size-4" strokeWidth={3} /> : <Icon className="size-4" />}
            </span>
            <span className={cn("text-[11px] leading-tight font-medium sm:text-xs", ok ? "text-foreground" : "text-muted-foreground")}>{t(s.key)}</span>
          </li>
        );
      })}
    </ol>
  );
}
