"use client";

import { useTranslations } from "next-intl";
import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { AssetStatus, RouteStatus, TransactionStatus, ViabilityLevel } from "@/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const VIABILITY_STYLE: Record<ViabilityLevel, { icon: typeof CircleCheck; className: string }> = {
  GREEN: { icon: CircleCheck, className: "border-status-good/40 bg-status-good/10 text-status-good-ink" },
  YELLOW: { icon: TriangleAlert, className: "border-status-warning/50 bg-status-warning/15 text-foreground" },
  RED: { icon: CircleX, className: "border-status-critical/40 bg-status-critical/10 text-status-critical" },
};

/** Semáforo de viabilidade: cor de status sempre acompanhada de ícone e texto. */
export function ViabilityBadge({ level, className }: { level: ViabilityLevel; className?: string }) {
  const t = useTranslations("enums.viability");
  const { icon: Icon, className: style } = VIABILITY_STYLE[level];
  return (
    <Badge variant="outline" className={cn("gap-1", style, className)}>
      <Icon className="size-3.5" />
      {t(level)}
    </Badge>
  );
}

export function AssetStatusBadge({ status }: { status: AssetStatus }) {
  const t = useTranslations("enums.assetStatus");
  return <Badge variant={status === "ACTIVE" ? "secondary" : "outline"}>{t(status)}</Badge>;
}

export function RouteStatusBadge({ status }: { status: RouteStatus }) {
  const t = useTranslations("enums.routeStatus");
  const variant = status === "PAID" ? "default" : status === "CANCELLED" || status === "DRAFT" || status === "PLANNED" ? "outline" : "secondary";
  return <Badge variant={variant}>{t(status)}</Badge>;
}

export function TxStatusBadge({ status }: { status: TransactionStatus }) {
  const t = useTranslations("enums.txStatus");
  return (
    <Badge variant={status === "CONFIRMED" ? "secondary" : "outline"} className={cn(status === "VOID" && "line-through")}>
      {t(status)}
    </Badge>
  );
}
