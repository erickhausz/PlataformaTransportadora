"use client";

import { useTranslations } from "next-intl";
import { CircleCheck, CircleHelp, CircleX, TriangleAlert } from "lucide-react";
import type { PlanStatus } from "@/lib/maintenance";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STYLE: Record<PlanStatus, { icon: typeof CircleCheck; badge: string; bar: string }> = {
  OVERDUE: { icon: CircleX, badge: "border-status-critical/40 bg-status-critical/10 text-status-critical", bar: "bg-status-critical" },
  DUE_SOON: { icon: TriangleAlert, badge: "border-status-warning/60 bg-status-warning/15 text-foreground", bar: "bg-status-warning" },
  OK: { icon: CircleCheck, badge: "border-status-good/40 bg-status-good/10 text-status-good-ink", bar: "bg-status-good" },
  NO_HISTORY: { icon: CircleHelp, badge: "text-muted-foreground", bar: "bg-muted-foreground/40" },
};

/** Status do plano: cor reservada de status sempre com ícone e texto. */
export function PlanStatusBadge({ status }: { status: PlanStatus }) {
  const t = useTranslations("maintenance.status");
  const s = STYLE[status];
  return (
    <Badge variant="outline" className={cn("gap-1", s.badge)}>
      <s.icon className="size-3" />
      {t(status)}
    </Badge>
  );
}

/** Barra de quanto do intervalo já foi consumido (milhas ou dias, o que estiver mais perto). */
export function PlanProgress({ status, progress }: { status: PlanStatus; progress: number }) {
  const pct = Math.min(100, Math.round(progress * 100));
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", STYLE[status].bar)} style={{ width: `${status === "NO_HISTORY" ? 0 : pct}%` }} />
    </div>
  );
}
