"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Calculator, CheckCheck, CheckCircle2, ChevronLeft, ExternalLink, ChevronRight, Plus, Sparkles, Trash2 } from "lucide-react";
import { formatMiles, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { confirmPlanned, deleteRoute, generateWeek, planLaneOn, reassignRoute } from "@/server/actions/routes";
import type { LaneDTO, WeekLoad } from "@/server/queries/customers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RouteStatusBadge } from "@/components/shared/badges";
import { intlLocale } from "@/i18n/config";

type Opt = { id: string; label: string };
type TruckSummary = { truckId: string; unit: string; loads: number; days: number; miles: number; gross: number; profit: number };
const NONE = "none";
const DAY = 86_400_000;
// Até o caminhão sair, a carga pode ser remanejada (caminhão, motorista, dia) ou removida
const EDITABLE = new Set(["PLANNED", "DRAFT", "BOOKED"]);

const VIAB: Record<string, string> = {
  GREEN: "border-l-status-good",
  YELLOW: "border-l-status-warning",
  RED: "border-l-status-critical",
};

export function PlannerBoard({
  weekStart,
  loads,
  trucks: truckSummary,
  lanes,
  truckOpts,
  driverOpts,
  canWrite,
}: {
  weekStart: string;
  loads: WeekLoad[];
  trucks: TruckSummary[];
  lanes: LaneDTO[];
  truckOpts: Opt[];
  driverOpts: Opt[];
  canWrite: boolean;
}) {
  const t = useTranslations("planner");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState<string | null>(null);

  const startMs = Date.parse(`${weekStart}T00:00:00Z`);
  const days = Array.from({ length: 7 }, (_, i) => new Date(startMs + i * DAY).toISOString().slice(0, 10));
  const shift = (weeks: number) => new Date(startMs + weeks * 7 * DAY).toISOString().slice(0, 10);
  const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale(locale), { ...opts, timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
  const today = new Date().toISOString().slice(0, 10);

  const planned = loads.filter((l) => l.status === "PLANNED");
  const totals = {
    loads: loads.length,
    gross: loads.reduce((s, l) => s + l.gross, 0),
    profit: loads.reduce((s, l) => s + l.profit, 0),
    miles: loads.reduce((s, l) => s + l.miles, 0),
    conflicts: loads.filter((l) => l.conflict).length,
  };
  // Rotas fixas ativas sem caminhão padrão: a geração automática pula, precisam de atenção
  const lanesWithoutTruck = lanes.filter((l) => !l.defaultTruckId && l.weekdays.length > 0);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        if (success) toast.success(success);
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  const generate = () =>
    start(async () => {
      const res = await generateWeek(weekStart);
      if (!res.ok) {
        toast.error(tAll(res.error as never));
        return;
      }
      const { created, skipped } = res.data!;
      if (created === 0 && skipped === 0) toast.info(t("nothingToGenerate"));
      else toast.success(t("generated", { created, skipped }));
      router.refresh();
    });

  const loadCard = (l: WeekLoad) => {
    const editable = canWrite && EDITABLE.has(l.status);
    return (
      <div key={l.id} className={cn("grid min-w-0 gap-1.5 overflow-hidden rounded-lg border border-l-4 bg-card p-2.5 text-xs shadow-xs", VIAB[l.viability])}>
        <div className="grid gap-1">
          <Link href={`/routes/${l.id}`} className="min-w-0 truncate text-sm font-semibold hover:underline" title={l.customerName ?? ""}>
            {l.customerName ?? t("noCustomer")}
          </Link>
          <span>
            <RouteStatusBadge status={l.status} />
          </span>
        </div>
        <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
          {l.lane.split(" → ")[0]} <ArrowRight className="size-3" /> {l.lane.split(" → ")[1]}
          {l.stopsCount > 0 && <span>(+{l.stopsCount})</span>}
        </p>
        {l.conflict && (
          <p className="flex items-center gap-1 font-medium text-status-critical">
            <AlertTriangle className="size-3.5" /> {t("conflict")}
          </p>
        )}
        {editable ? (
          <div className="grid gap-1">
            <Select value={l.truckId} disabled={pending} onValueChange={(v) => run(() => reassignRoute(l.id, { truckId: v }))}>
              <SelectTrigger size="sm" className="h-7 w-full text-xs" aria-label={t("truck")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {truckOpts.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {t("truck")} {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={l.driverId ?? NONE}
              disabled={pending}
              onValueChange={(v) => run(() => reassignRoute(l.id, { driverId: v === NONE ? null : v }))}
            >
              <SelectTrigger size="sm" className="h-7 w-full text-xs" aria-label={t("driver")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("noDriver")}</SelectItem>
                {driverOpts.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={l.date} disabled={pending} onValueChange={(v) => run(() => reassignRoute(l.id, { pickupDate: v }), t("moved"))}>
              <SelectTrigger size="sm" className="h-7 w-full text-xs capitalize" aria-label={t("day")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {days.map((d) => (
                  <SelectItem key={d} value={d} className="capitalize">
                    {fmtDay(d, { weekday: "short", day: "2-digit", month: "short" })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {t("truck")} {l.truckUnit}
            {l.driverName && ` · ${l.driverName}`}
          </p>
        )}
        <div className="flex items-center justify-between gap-1 tabular-nums">
          <span className="text-muted-foreground">{formatMiles(l.miles)}</span>
          <span>
            {formatUsd(l.gross)} ·{" "}
            <span className={cn("font-semibold", l.profit < 0 ? "text-status-critical" : "text-status-good")}>{formatUsd(l.profit)}</span>
          </span>
        </div>
        <div className="flex gap-1">
          {canWrite && l.status === "PLANNED" ? (
            <Button size="sm" className="h-7 flex-1 text-xs" disabled={pending} onClick={() => run(() => confirmPlanned([l.id]), t("confirmed", { count: 1 }))}>
              <CheckCircle2 /> {t("confirm")}
            </Button>
          ) : (
            <Button size="sm" variant="outline" className="h-7 flex-1 text-xs" asChild>
              <Link href={`/routes/${l.id}`}>
                <ExternalLink /> {t("open")}
              </Link>
            </Button>
          )}
          {editable && (
            <Button
              size="icon-sm"
              variant="ghost"
              className="size-7"
              disabled={pending}
              aria-label={tc("delete")}
              onClick={() => confirm(l.status === "BOOKED" ? t("removeBookedConfirm") : t("removeConfirm")) && run(() => deleteRoute(l.id), tc("deleted"))}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
    );
  };

  const addPanel = (date: string) => {
    const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
    // Primeiro as rotas que já rodam nesse dia da semana, depois as demais
    const sorted = [...lanes].sort((a, b) => Number(b.weekdays.includes(dow)) - Number(a.weekdays.includes(dow)));
    return (
      <div className="grid gap-1.5 rounded-lg border border-dashed bg-muted/40 p-2">
        <Select
          disabled={pending}
          onValueChange={(laneId) =>
            run(async () => {
              const res = await planLaneOn(laneId, date);
              if (res.ok) setAdding(null);
              return res;
            }, t("added"))
          }
        >
          <SelectTrigger size="sm" className="h-8 w-full text-xs">
            <SelectValue placeholder={t("pickLane")} />
          </SelectTrigger>
          <SelectContent>
            {sorted.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.customerName} · {l.originCity} → {l.destCity}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button size="sm" variant="outline" className="h-8 text-xs" asChild>
          <Link href={`/analyzer?date=${date}`}>
            <Calculator /> {t("newOneOff")}
          </Link>
        </Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setAdding(null)}>
          {tc("cancel")}
        </Button>
      </div>
    );
  };

  const kpis = [
    { label: t("kpiLoads"), value: String(totals.loads) },
    { label: t("kpiGross"), value: formatUsd(totals.gross) },
    { label: t("kpiProfit"), value: formatUsd(totals.profit), bad: totals.profit < 0 },
    { label: t("kpiMiles"), value: formatMiles(totals.miles) },
    { label: t("kpiConflicts"), value: String(totals.conflicts), bad: totals.conflicts > 0 },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" asChild aria-label={t("prevWeek")}>
            <Link href={`/planner?week=${shift(-1)}`}>
              <ChevronLeft />
            </Link>
          </Button>
          <span className="min-w-52 text-center font-medium">
            {fmtDay(days[0], { day: "2-digit", month: "short" })} – {fmtDay(days[6], { day: "2-digit", month: "short", year: "numeric" })}
          </span>
          <Button variant="outline" size="icon" asChild aria-label={t("nextWeek")}>
            <Link href={`/planner?week=${shift(1)}`}>
              <ChevronRight />
            </Link>
          </Button>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/planner">{t("thisWeek")}</Link>
          </Button>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={pending} onClick={generate}>
              <Sparkles /> {t("generate")}
            </Button>
            <Button
              disabled={pending || planned.length === 0}
              onClick={() => run(() => confirmPlanned(planned.map((l) => l.id)), t("confirmed", { count: planned.length }))}
            >
              <CheckCheck /> {t("confirmAll", { count: planned.length })}
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {kpis.map((k) => (
          <Card key={k.label} className="py-3">
            <CardContent className="px-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className={cn("text-lg font-semibold tabular-nums", k.bad && "text-status-critical")}>{k.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {lanesWithoutTruck.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-status-warning/50 bg-status-warning/10 px-3 py-2 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warning" />
          {t("lanesWithoutTruck", { count: lanesWithoutTruck.length })}
        </p>
      )}

      <div className="-mx-4 overflow-x-auto px-4 pb-2">
        <div className="grid min-w-[1260px] grid-cols-[repeat(7,minmax(0,1fr))] gap-2">
          {days.map((d) => {
            const dayLoads = loads.filter((l) => l.date === d);
            const dayProfit = dayLoads.reduce((s, l) => s + l.profit, 0);
            return (
              <div key={d} className={cn("grid min-w-0 grid-cols-1 content-start gap-2 rounded-xl border bg-muted/20 p-2", d === today && "border-primary/60 bg-primary/5")}>
                <div className="flex items-baseline justify-between px-0.5">
                  <span className="text-sm font-semibold capitalize">{fmtDay(d, { weekday: "short", day: "2-digit" })}</span>
                  {dayLoads.length > 0 && (
                    <span className={cn("text-xs tabular-nums", dayProfit < 0 ? "text-status-critical" : "text-muted-foreground")}>{formatUsd(dayProfit)}</span>
                  )}
                </div>
                {dayLoads.map(loadCard)}
                {canWrite &&
                  (adding === d ? (
                    addPanel(d)
                  ) : (
                    <Button variant="ghost" size="sm" className="h-8 border border-dashed text-xs text-muted-foreground" onClick={() => setAdding(d)}>
                      <Plus /> {t("add")}
                    </Button>
                  ))}
              </div>
            );
          })}
        </div>
      </div>

      {truckSummary.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("byTruck")}</CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 font-medium">{t("truck")}</th>
                  <th className="py-2 text-right font-medium">{t("kpiLoads")}</th>
                  <th className="py-2 text-right font-medium">{t("busyDays")}</th>
                  <th className="py-2 text-right font-medium">{t("kpiMiles")}</th>
                  <th className="py-2 text-right font-medium">{t("kpiGross")}</th>
                  <th className="py-2 text-right font-medium">{t("kpiProfit")}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {truckSummary.map((s) => (
                  <tr key={s.truckId} className="border-b last:border-0">
                    <td className="py-2 font-medium">{s.unit}</td>
                    <td className="py-2 text-right">{s.loads}</td>
                    <td className="py-2 text-right">
                      <Badge variant={s.days > 6 ? "destructive" : s.days >= 5 ? "secondary" : "outline"}>{Math.min(s.days, 7)}/7</Badge>
                    </td>
                    <td className="py-2 text-right">{formatMiles(s.miles)}</td>
                    <td className="py-2 text-right">{formatUsd(s.gross)}</td>
                    <td className={cn("py-2 text-right font-medium", s.profit < 0 && "text-status-critical")}>{formatUsd(s.profit)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
