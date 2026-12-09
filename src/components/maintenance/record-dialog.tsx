"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import type { MaintenanceType } from "@/generated/prisma/enums";
import { saveRecord } from "@/server/actions/maintenance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

export const MAINTENANCE_TYPES: MaintenanceType[] = ["PREVENTIVE", "REPAIR", "TIRES", "INSPECTION", "OTHER"];

export interface RecordTruckOption {
  id: string;
  unitNumber: string;
  estimatedOdometer: number | null;
  plans: { id: string; name: string; type: MaintenanceType }[];
}

export function RecordDialog({
  trucks,
  initial,
  onClose,
}: {
  trucks: RecordTruckOption[];
  initial: { truckId?: string; scheduleId?: string };
  onClose: () => void;
}) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const [truckId, setTruckId] = useState(initial.truckId ?? trucks[0]?.id ?? "");
  const truck = trucks.find((x) => x.id === truckId);
  const initialPlan = truck?.plans.find((p) => p.id === initial.scheduleId);
  const [scheduleId, setScheduleId] = useState(initialPlan?.id ?? "none");
  const [type, setType] = useState<MaintenanceType>(initialPlan?.type ?? "REPAIR");
  const [description, setDescription] = useState(initialPlan?.name ?? "");
  const [paid, setPaid] = useState(true);
  const { formAction, pending, fieldError } = useFormAction(saveRecord, { successMessage: t("recordSaved"), onSuccess: onClose });

  const pickPlan = (id: string) => {
    setScheduleId(id);
    const plan = truck?.plans.find((p) => p.id === id);
    if (plan) {
      setType(plan.type);
      setDescription(plan.name);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("recordService")}</DialogTitle>
          <DialogDescription>{t("recordHint")}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          <input type="hidden" name="paid" value={paid ? "on" : "off"} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="truckId" label={t("truck")}>
              <Select
                name="truckId"
                value={truckId}
                onValueChange={(v) => {
                  setTruckId(v);
                  setScheduleId("none");
                }}
              >
                <SelectTrigger id="truckId" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {trucks.map((x) => (
                    <SelectItem key={x.id} value={x.id}>
                      {x.unitNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field name="scheduleId" label={t("plan")} hint={t("planHint")}>
              <Select name="scheduleId" value={scheduleId} onValueChange={pickPlan}>
                <SelectTrigger id="scheduleId" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t("noPlan")}</SelectItem>
                  {(truck?.plans ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field name="type" label={t("type")}>
              <Select name="type" value={type} onValueChange={(v) => setType(v as MaintenanceType)}>
                <SelectTrigger id="type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MAINTENANCE_TYPES.map((v) => (
                    <SelectItem key={v} value={v}>
                      {t(`types.${v}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field name="date" label={t("date")} error={fieldError("date")}>
              <Input id="date" name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
            </Field>
            <Field name="description" label={t("description")} error={fieldError("description")} className="sm:col-span-2">
              <Input
                id="description"
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t("descriptionPlaceholder")}
                required
              />
            </Field>
            <Field name="odometer" label={t("odometer")} hint={truck?.estimatedOdometer != null ? t("estimatedHint", { miles: truck.estimatedOdometer.toLocaleString("en-US") }) : undefined}>
              <NumberInput id="odometer" name="odometer" step="1" suffix="mi" defaultValue={truck?.estimatedOdometer ?? ""} key={`odo-${truckId}`} />
            </Field>
            <Field name="cost" label={t("cost")} error={fieldError("cost")}>
              <NumberInput id="cost" name="cost" prefix="$" required />
            </Field>
            <Field name="vendor" label={t("vendor")}>
              <Input id="vendor" name="vendor" placeholder="Rush Truck Center" />
            </Field>
            <Field name="invoiceNumber" label={t("invoice")}>
              <Input id="invoiceNumber" name="invoiceNumber" />
            </Field>
            <Field name="downtimeDays" label={t("downtime")}>
              <NumberInput id="downtimeDays" name="downtimeDays" step="0.5" suffix={t("days")} />
            </Field>
            <div className="flex items-center gap-3 self-end pb-1.5">
              <Switch id="paid-switch" checked={paid} onCheckedChange={setPaid} />
              <Label htmlFor="paid-switch" className="font-normal">
                {t("paidNow")}
              </Label>
            </div>
            <Field name="notes" label={tc("notes")} className="sm:col-span-2">
              <Textarea id="notes" name="notes" rows={2} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">{t("financeHint")}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {pending ? tc("saving") : tc("save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
