"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowRight, Calculator, Clock, Loader2, Pencil, Trash2 } from "lucide-react";
import { formatMiles, formatRate, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteLane, updateLane } from "@/server/actions/customers";
import type { LaneDTO } from "@/server/queries/customers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";
import { WeekdayBadges, WeekdayPicker } from "./weekday-picker";

type Opt = { id: string; label: string };
const NONE = "none";

function LaneDialog({ lane, trucks, trailers, drivers, onClose }: { lane: LaneDTO; trucks: Opt[]; trailers: Opt[]; drivers: Opt[]; onClose: () => void }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const [days, setDays] = useState(lane.weekdays);
  const [active, setActive] = useState(lane.active);
  const { formAction, pending, fieldError } = useFormAction(updateLane, { onSuccess: onClose });
  const select = (name: string, label: string, opts: Opt[], value: string | null) => (
    <Field name={name} label={label}>
      <Select name={name} defaultValue={value ?? NONE}>
        <SelectTrigger id={name} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>—</SelectItem>
          {opts.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("editLane")}</DialogTitle>
          <DialogDescription>
            {lane.originLabel} → {lane.destinationLabel}
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          <input type="hidden" name="id" value={lane.id} />
          <input type="hidden" name="active" value={active ? "on" : "off"} />
          <Field name="name" label={t("laneName")}>
            <Input id="name" name="name" defaultValue={lane.name ?? ""} placeholder={t("laneNamePlaceholder")} />
          </Field>
          <div className="grid gap-1.5">
            <Label>{t("weekdays")}</Label>
            <WeekdayPicker value={days} onChange={setDays} name="weekdays" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="grossRate" label={t("rate")} error={fieldError("grossRate")}>
              <NumberInput id="grossRate" name="grossRate" prefix="$" defaultValue={lane.grossRate} required />
            </Field>
            <Field name="pickupTime" label={t("pickupTime")}>
              <Input id="pickupTime" name="pickupTime" type="time" defaultValue={lane.pickupTime ?? ""} />
            </Field>
            <Field name="tolls" label={t("tolls")}>
              <NumberInput id="tolls" name="tolls" prefix="$" defaultValue={lane.tolls || ""} />
            </Field>
            <Field name="portFees" label={t("portFees")}>
              <NumberInput id="portFees" name="portFees" prefix="$" defaultValue={lane.portFees || ""} />
            </Field>
            <Field name="lumperFees" label={t("lumper")}>
              <NumberInput id="lumperFees" name="lumperFees" prefix="$" defaultValue={lane.lumperFees || ""} />
            </Field>
            <Field name="otherCosts" label={t("otherCosts")}>
              <NumberInput id="otherCosts" name="otherCosts" prefix="$" defaultValue={lane.otherCosts || ""} />
            </Field>
            {select("defaultTruckId", t("defaultTruck"), trucks, lane.defaultTruckId)}
            {select("defaultDriverId", t("defaultDriver"), drivers, lane.defaultDriverId)}
            {select("defaultTrailerId", t("defaultTrailer"), trailers, lane.defaultTrailerId)}
          </div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Switch id="lane-active" checked={active} onCheckedChange={setActive} />
              <Label htmlFor="lane-active" className="font-normal">
                {t("laneActive")}
              </Label>
            </div>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {tc("save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function LanesList({
  lanes,
  trucks,
  trailers,
  drivers,
  canWrite,
}: {
  lanes: LaneDTO[];
  trucks: Opt[];
  trailers: Opt[];
  drivers: Opt[];
  canWrite: boolean;
}) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const router = useRouter();
  const [editing, setEditing] = useState<LaneDTO | null>(null);
  const [pending, start] = useTransition();
  const label = (opts: Opt[], id: string | null) => opts.find((o) => o.id === id)?.label ?? null;

  if (lanes.length === 0) {
    return (
      <div className="grid justify-items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center">
        <p className="max-w-md text-sm text-muted-foreground">{t("noLanes")}</p>
        <Button asChild variant="outline">
          <Link href="/analyzer">
            <Calculator /> {t("createInAnalyzer")}
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="grid gap-3">
        {lanes.map((l) => {
          const miles = l.loadedMiles + l.deadheadMiles;
          return (
            <div key={l.id} className={cn("grid gap-3 rounded-xl border p-4 sm:grid-cols-[minmax(0,1fr)_auto]", !l.active && "opacity-60")}>
              <div className="grid min-w-0 gap-1.5">
                <p className="flex flex-wrap items-center gap-1.5 font-medium">
                  {l.name && <span className="mr-1 rounded bg-muted px-1.5 py-0.5 text-xs">{l.name}</span>}
                  {l.originLabel} <ArrowRight className="size-3.5 text-muted-foreground" /> {l.destinationLabel}
                  {l.stops.length > 0 && <Badge variant="outline">{t("viaStops", { count: l.stops.length })}</Badge>}
                  {!l.active && <Badge variant="outline">{t("inactive")}</Badge>}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <WeekdayBadges days={l.weekdays} />
                  {l.pickupTime && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" /> {l.pickupTime}
                    </span>
                  )}
                  <span>· {formatMiles(miles)}</span>
                  <span>
                    · {formatUsd(l.grossRate)} ({formatRate(miles > 0 ? l.grossRate / miles : 0)}
                    {tc("perMile")})
                  </span>
                  {(label(trucks, l.defaultTruckId) || label(drivers, l.defaultDriverId)) && (
                    <span>· {[label(trucks, l.defaultTruckId), label(drivers, l.defaultDriverId)].filter(Boolean).join(" · ")}</span>
                  )}
                </div>
                {!l.defaultTruckId && <p className="text-xs text-status-critical">{t("needDefaultTruck")}</p>}
              </div>
              {canWrite && (
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="outline" onClick={() => setEditing(l)}>
                    <Pencil /> {tc("edit")}
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={tc("delete")}
                    onClick={() => {
                      if (!confirm(t("deleteLaneConfirm"))) return;
                      start(async () => {
                        const res = await deleteLane(l.id);
                        if (res.ok) {
                          toast.success(tc("deleted"));
                          router.refresh();
                        } else toast.error(tAll(res.error as never));
                      });
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {editing && <LaneDialog lane={editing} trucks={trucks} trailers={trailers} drivers={drivers} onClose={() => setEditing(null)} />}
    </>
  );
}
