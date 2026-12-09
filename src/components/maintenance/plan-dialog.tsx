"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { savePlan } from "@/server/actions/maintenance";
import type { PlanView } from "@/server/queries/maintenance";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";
import { MAINTENANCE_TYPES } from "./record-dialog";

export function PlanDialog({ truckId, plan, onClose }: { truckId: string; plan?: PlanView; onClose: () => void }) {
  const t = useTranslations("maintenance");
  const tc = useTranslations("common");
  const { formAction, pending, fieldError } = useFormAction(savePlan, { onSuccess: onClose });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{plan ? t("editPlan") : t("newPlan")}</DialogTitle>
          <DialogDescription>{t("planDialogHint")}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          <input type="hidden" name="truckId" value={truckId} />
          {plan && <input type="hidden" name="id" value={plan.id} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field name="name" label={t("planName")} error={fieldError("name")} className="sm:col-span-2">
              <Input id="name" name="name" defaultValue={plan?.name} required placeholder={t("planNamePlaceholder")} />
            </Field>
            <Field name="type" label={t("type")}>
              <Select name="type" defaultValue={plan?.type ?? "PREVENTIVE"}>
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
            <div />
            <Field name="intervalMiles" label={t("intervalMiles")} error={fieldError("intervalMiles")}>
              <NumberInput id="intervalMiles" name="intervalMiles" step="1" suffix="mi" defaultValue={plan?.intervalMiles ?? ""} placeholder="25000" />
            </Field>
            <Field name="intervalDays" label={t("intervalDays")}>
              <NumberInput id="intervalDays" name="intervalDays" step="1" suffix={t("days")} defaultValue={plan?.intervalDays ?? ""} placeholder="180" />
            </Field>
            <Field name="lastDoneAt" label={t("lastDoneAt")}>
              <Input id="lastDoneAt" name="lastDoneAt" type="date" defaultValue={plan?.lastDoneAt ?? ""} />
            </Field>
            <Field name="lastDoneOdometer" label={t("lastDoneOdometer")}>
              <NumberInput id="lastDoneOdometer" name="lastDoneOdometer" step="1" suffix="mi" defaultValue={plan?.lastDoneOdometer ?? ""} />
            </Field>
            <Field name="notes" label={tc("notes")} className="sm:col-span-2">
              <Textarea id="notes" name="notes" rows={2} defaultValue={plan?.notes ?? ""} />
            </Field>
          </div>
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
