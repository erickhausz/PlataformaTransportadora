"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { ChevronRight, Gauge, ListPlus, Loader2, MoreHorizontal, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { formatDateShort, formatNumber, formatRate, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { MaintenanceRecordView, PlanView, TruckMaintenanceView } from "@/server/queries/maintenance";
import { addDefaultPlans, addDefaultPlansToAll, deletePlan, deleteRecord, updateOdometer } from "@/server/actions/maintenance";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NumberInput } from "@/components/forms/field";
import { PlanProgress, PlanStatusBadge } from "./plan-status";
import { RecordDialog, type RecordTruckOption } from "./record-dialog";
import { PlanDialog } from "./plan-dialog";

type RecordInit = { truckId?: string; scheduleId?: string } | null;

function toOptions(trucks: TruckMaintenanceView[]): RecordTruckOption[] {
  return trucks.map((t) => ({
    id: t.id,
    unitNumber: t.unitNumber,
    estimatedOdometer: t.estimatedOdometer,
    plans: t.plans.map((p) => ({ id: p.id, name: p.name, type: p.type })),
  }));
}

/** "vence em 2.000 mi · 12 dias" / "vencido há 300 mi" — o que se aplica ao plano. */
function useDueText() {
  const t = useTranslations("maintenance");
  return (p: PlanView) => {
    if (p.status === "NO_HISTORY") return t("noHistoryHint");
    const parts: string[] = [];
    if (p.milesLeft != null) parts.push(p.milesLeft < 0 ? t("overMiles", { miles: formatNumber(-p.milesLeft) }) : t("leftMiles", { miles: formatNumber(p.milesLeft) }));
    if (p.daysLeft != null) parts.push(p.daysLeft < 0 ? t("overDays", { days: -p.daysLeft }) : t("leftDays", { days: p.daysLeft }));
    return parts.join(" · ");
  };
}

function useRun() {
  const router = useRouter();
  const tAll = useTranslations();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        router.refresh();
      } else toast.error(tAll((res.error ?? "common.error") as never));
    });
  return { run, pending };
}

/** Linha de um plano preventivo: nome, intervalo, progresso e ações. */
function PlanRow({
  plan,
  showTruck,
  canWrite,
  onRecord,
  onEdit,
  onDelete,
}: {
  plan: PlanView;
  showTruck?: boolean;
  canWrite: boolean;
  onRecord: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const locale = useLocale();
  const dueText = useDueText();
  const interval = [
    plan.intervalMiles ? `${formatNumber(plan.intervalMiles)} mi` : null,
    plan.intervalDays ? t("everyDays", { days: plan.intervalDays }) : null,
  ]
    .filter(Boolean)
    .join(" / ");

  return (
    <div className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
      <div className="grid min-w-0 gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {showTruck && (
            <Link href={`/maintenance/${plan.truckId}`} className="rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold hover:underline">
              {plan.truckUnit}
            </Link>
          )}
          <span className="font-medium">{plan.name}</span>
          <PlanStatusBadge status={plan.status} />
        </div>
        <PlanProgress status={plan.status} progress={plan.progress} />
        <p className="text-xs text-muted-foreground">
          {t("every")} {interval}
          {plan.lastDoneAt && ` · ${t("lastDone", { date: formatDateShort(plan.lastDoneAt, locale) })}`}
          {plan.lastDoneOdometer != null && ` @ ${formatNumber(plan.lastDoneOdometer)} mi`}
          {" · "}
          <span className={cn(plan.status === "OVERDUE" && "font-medium text-status-critical")}>{dueText(plan)}</span>
        </p>
      </div>
      {canWrite && (
        <div className="flex items-center gap-1">
          <Button size="sm" variant={plan.status === "OVERDUE" ? "default" : "outline"} onClick={onRecord}>
            <Wrench /> {t("record")}
          </Button>
          {(onEdit || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label={tc("actions")}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onEdit && (
                  <DropdownMenuItem onSelect={onEdit}>
                    <Pencil /> {tc("edit")}
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                      <Trash2 /> {tc("delete")}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      )}
    </div>
  );
}

function RecordsTable({ records, showTruck, canWrite }: { records: MaintenanceRecordView[]; showTruck?: boolean; canWrite: boolean }) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useRun();
  if (records.length === 0) return <p className="py-8 text-center text-sm text-muted-foreground">{t("noRecords")}</p>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("date")}</TableHead>
          {showTruck && <TableHead>{t("truck")}</TableHead>}
          <TableHead>{t("description")}</TableHead>
          <TableHead className="hidden md:table-cell">{t("type")}</TableHead>
          <TableHead className="hidden text-right lg:table-cell">{t("odometer")}</TableHead>
          <TableHead className="text-right">{t("cost")}</TableHead>
          {canWrite && <TableHead className="w-10" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="whitespace-nowrap">{formatDateShort(r.date, locale)}</TableCell>
            {showTruck && (
              <TableCell>
                <Link href={`/maintenance/${r.truckId}`} className="font-medium hover:underline">
                  {r.truckUnit}
                </Link>
              </TableCell>
            )}
            <TableCell className="max-w-72">
              <p className="truncate font-medium" title={r.description}>
                {r.description}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {[r.planName, r.vendor, r.invoiceNumber && `#${r.invoiceNumber}`, r.downtimeDays ? t("downtimeShort", { days: r.downtimeDays }) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">{t(`types.${r.type}`)}</TableCell>
            <TableCell className="hidden text-right tabular-nums lg:table-cell">{r.odometer != null ? formatNumber(r.odometer) : "—"}</TableCell>
            <TableCell className="text-right font-medium tabular-nums">{formatUsd(r.cost)}</TableCell>
            {canWrite && (
              <TableCell>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  disabled={pending}
                  aria-label={tc("delete")}
                  onClick={() => {
                    if (confirm(t("deleteRecordConfirm"))) run(() => deleteRecord(r.id), tc("deleted"));
                  }}
                >
                  <Trash2 />
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Custo real de manutenção por milha comparado com a reserva cadastrada no caminhão. */
function CpmCompare({ actual, reserve }: { actual: number | null; reserve: number }) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  if (actual == null) return <span className="text-muted-foreground">—</span>;
  const over = reserve > 0 && actual > reserve;
  return (
    <span className="grid">
      <span className={cn("font-semibold tabular-nums", over && "text-status-critical")}>
        {formatRate(actual)}
        {tc("perMile")}
      </span>
      <span className="text-xs text-muted-foreground">
        {t("reserve")} {formatRate(reserve)}
        {tc("perMile")}
      </span>
    </span>
  );
}

// ─── Visão da frota ─────────────────────────────────────────────

export function MaintenanceOverview({
  trucks,
  alerts,
  records,
  canWrite,
  windowDays,
}: {
  trucks: TruckMaintenanceView[];
  alerts: PlanView[];
  records: MaintenanceRecordView[];
  canWrite: boolean;
  windowDays: number;
}) {
  const t = useTranslations("maintenance");
  const [recording, setRecording] = useState<RecordInit>(null);
  const overdue = alerts.filter((a) => a.status === "OVERDUE").length;
  const dueSoon = alerts.length - overdue;
  const spend = trucks.reduce((s, x) => s + x.spendWindow, 0);
  const miles = trucks.reduce((s, x) => s + x.milesWindow, 0);
  const reserveAvg = trucks.length ? trucks.reduce((s, x) => s + x.reservePerMile, 0) / trucks.length : 0;

  const tiles = [
    { label: t("overdue"), value: String(overdue), tone: overdue > 0 ? "text-status-critical" : "" },
    { label: t("dueSoon"), value: String(dueSoon), tone: "" },
    { label: t("spendWindow", { days: windowDays }), value: formatUsd(spend), tone: "" },
    { label: t("fleetCpm"), node: <CpmCompare actual={miles > 0 ? spend / miles : null} reserve={reserveAvg} /> },
  ];

  return (
    <>
      {canWrite && (
        <div className="mb-4 flex flex-wrap justify-end gap-2">
          <ApplyDefaultsAll />
          <Button size="lg" onClick={() => setRecording({})}>
            <Plus /> {t("recordService")}
          </Button>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((k) => (
          <Card key={k.label} className="gap-1 py-4">
            <CardContent className="grid gap-1 px-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              {k.node ?? <p className={cn("text-2xl font-semibold tabular-nums", k.tone)}>{k.value}</p>}
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("alerts")}</CardTitle>
            <CardDescription>{t("alertsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {alerts.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("noAlerts")}</p>
            ) : (
              alerts.map((p) => (
                <PlanRow key={p.id} plan={p} showTruck canWrite={canWrite} onRecord={() => setRecording({ truckId: p.truckId, scheduleId: p.id })} />
              ))
            )}
          </CardContent>
        </Card>

        <div className="grid content-start gap-3">
          {trucks.map((x) => (
            <Link key={x.id} href={`/maintenance/${x.id}`} className="group">
              <Card className="gap-3 py-4 transition-colors group-hover:border-primary/50">
                <CardHeader className="px-4">
                  <CardTitle className="flex items-center gap-2 text-base">
                    {t("unit")} {x.unitNumber}
                    {x.worst && x.worst !== "OK" && <PlanStatusBadge status={x.worst} />}
                  </CardTitle>
                  <CardDescription className="truncate">{x.label}</CardDescription>
                  <CardAction>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </CardAction>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 px-4 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">{t("estimatedOdometer")}</p>
                    <p className="font-semibold tabular-nums">{x.estimatedOdometer != null ? `${formatNumber(x.estimatedOdometer)} mi` : "—"}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t("actualCpm")}</p>
                    <CpmCompare actual={x.actualCpm} reserve={x.reservePerMile} />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      </div>

      <Card className="mt-4 pb-0">
        <CardHeader>
          <CardTitle className="text-base">{t("recentRecords")}</CardTitle>
        </CardHeader>
        <RecordsTable records={records} showTruck canWrite={canWrite} />
      </Card>

      {recording && <RecordDialog trucks={toOptions(trucks)} initial={recording} onClose={() => setRecording(null)} />}
    </>
  );
}

// ─── Visão de um caminhão ───────────────────────────────────────

export function TruckMaintenance({
  truck,
  records,
  canWrite,
  windowDays,
}: {
  truck: TruckMaintenanceView;
  records: MaintenanceRecordView[];
  canWrite: boolean;
  windowDays: number;
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { run, pending } = useRun();
  const [recording, setRecording] = useState<RecordInit>(null);
  const [planEditing, setPlanEditing] = useState<PlanView | "new" | null>(null);
  const [odometer, setOdometer] = useState("");
  const total = records.reduce((s, r) => s + r.cost, 0);
  const defaultNames = { pmA: t("defaults.pmA"), pmB: t("defaults.pmB"), dot: t("defaults.dot"), tires: t("defaults.tires") };

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gap-1 py-4">
          <CardContent className="grid gap-1 px-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Gauge className="size-3.5" /> {t("estimatedOdometer")}
            </p>
            <p className="text-2xl font-semibold tabular-nums">{truck.estimatedOdometer != null ? `${formatNumber(truck.estimatedOdometer)} mi` : "—"}</p>
            <p className="text-xs text-muted-foreground">
              {truck.odometer != null
                ? t("odometerBreakdown", {
                    reading: formatNumber(truck.odometer),
                    date: truck.odometerUpdatedAt ? formatDateShort(truck.odometerUpdatedAt, locale) : "—",
                    since: formatNumber(truck.milesSinceReading),
                  })
                : t("noOdometer")}
            </p>
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="grid gap-1 px-4">
            <p className="text-xs text-muted-foreground">{t("actualCpm")}</p>
            <CpmCompare actual={truck.actualCpm} reserve={truck.reservePerMile} />
            <p className="text-xs text-muted-foreground">{t("cpmWindow", { days: windowDays, miles: formatNumber(truck.milesWindow) })}</p>
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="grid gap-1 px-4">
            <p className="text-xs text-muted-foreground">{t("spendWindow", { days: windowDays })}</p>
            <p className="text-2xl font-semibold tabular-nums">{formatUsd(truck.spendWindow)}</p>
            <p className="text-xs text-muted-foreground">{t("historyTotal", { total: formatUsd(total) })}</p>
          </CardContent>
        </Card>
        {canWrite && (
          <Card className="gap-2 py-4">
            <CardContent className="grid gap-2 px-4">
              <p className="text-xs text-muted-foreground">{t("updateOdometer")}</p>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = Number(odometer);
                  if (value > 0) run(() => updateOdometer(truck.id, value), t("odometerSaved"));
                  setOdometer("");
                }}
              >
                <NumberInput aria-label={t("updateOdometer")} step="1" suffix="mi" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder={truck.estimatedOdometer ? String(truck.estimatedOdometer) : ""} />
                <Button type="submit" size="default" disabled={pending || !odometer}>
                  {pending ? <Loader2 className="animate-spin" /> : tc("save")}
                </Button>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">{t("plans")}</CardTitle>
          <CardDescription>{t("plansHint")}</CardDescription>
          {canWrite && (
            <CardAction className="flex gap-2">
              {truck.plans.length < 4 && (
                <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => addDefaultPlans(truck.id, defaultNames), t("defaultsAdded"))}>
                  <ListPlus /> <span className="hidden sm:inline">{t("addDefaults")}</span>
                </Button>
              )}
              <Button size="sm" onClick={() => setPlanEditing("new")}>
                <Plus /> <span className="hidden sm:inline">{t("newPlan")}</span>
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="divide-y">
          {truck.plans.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("noPlans")}</p>
          ) : (
            truck.plans.map((p) => (
              <PlanRow
                key={p.id}
                plan={p}
                canWrite={canWrite}
                onRecord={() => setRecording({ truckId: truck.id, scheduleId: p.id })}
                onEdit={() => setPlanEditing(p)}
                onDelete={() => {
                  if (confirm(t("deletePlanConfirm"))) run(() => deletePlan(p.id), tc("deleted"));
                }}
              />
            ))
          )}
        </CardContent>
      </Card>

      <Card className="pb-0">
        <CardHeader>
          <CardTitle className="text-base">{t("history")}</CardTitle>
          {canWrite && (
            <CardAction>
              <Button size="sm" onClick={() => setRecording({ truckId: truck.id })}>
                <Wrench /> {t("recordService")}
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <RecordsTable records={records} canWrite={canWrite} />
      </Card>

      {recording && <RecordDialog trucks={toOptions([truck])} initial={recording} onClose={() => setRecording(null)} />}
      {planEditing && <PlanDialog truckId={truck.id} plan={planEditing === "new" ? undefined : planEditing} onClose={() => setPlanEditing(null)} />}
    </>
  );
}

/** Planos padrão (PM-A, PM-B, inspeção anual DOT, rodízio de pneus) em todos os caminhões de uma vez. */
function ApplyDefaultsAll() {
  const t = useTranslations("maintenance");
  const tAll = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const names = { pmA: t("defaults.pmA"), pmB: t("defaults.pmB"), dot: t("defaults.dot"), tires: t("defaults.tires") };
  return (
    <Button
      size="lg"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await addDefaultPlansToAll(names);
          if (res.ok) {
            toast.success(t("defaultsAllAdded", { count: res.data?.count ?? 0 }));
            router.refresh();
          } else toast.error(tAll(res.error as never));
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" /> : <ListPlus />} {t("defaultsAll")}
    </Button>
  );
}
