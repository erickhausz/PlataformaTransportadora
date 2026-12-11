"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { TRUCK_EXPIRY_FIELDS } from "@/lib/compliance";
import { ExpiryFields } from "@/components/compliance/expiry-fields";
import { Loader2 } from "lucide-react";
import { saveTruck } from "@/server/actions/fleet";
import type { TruckDTO } from "@/server/queries/fleet";
import { formatUsd } from "@/lib/format";
import { round2 } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

const STATUSES = ["ACTIVE", "IN_SHOP", "INACTIVE", "SOLD"] as const;

const MONTHLY_FIELDS = [
  { name: "truckPaymentMonthly", label: "truckPayment" },
  { name: "primaryInsuranceMonthly", label: "primaryInsurance" },
  { name: "cargoInsuranceMonthly", label: "cargoInsurance" },
  { name: "eldMonthly", label: "eld" },
  { name: "otherFixedMonthly", label: "otherFixed" },
] as const;

const ANNUAL_FIELDS = [
  { name: "irpAnnual", label: "irpAnnual", monthlyKey: "irpMonthly" },
  { name: "ucrAnnual", label: "ucrAnnual", monthlyKey: "ucrMonthly" },
  { name: "hvut2290Annual", label: "hvut2290Annual", monthlyKey: "hvut2290Monthly" },
] as const;

type CostState = Record<(typeof MONTHLY_FIELDS)[number]["name"] | (typeof ANNUAL_FIELDS)[number]["name"], string>;

export function TruckForm({ truck }: { truck?: TruckDTO }) {
  const t = useTranslations("trucks");
  const tc = useTranslations("common");
  const ts = useTranslations("enums.assetStatus");
  const tco = useTranslations("compliance");
  const { formAction, pending, fieldError } = useFormAction(saveTruck, { redirectTo: "/fleet/trucks" });

  // Estado só dos custos para mostrar o total fixo mensal em tempo real
  const [costs, setCosts] = useState<CostState>(() => {
    const init = {} as CostState;
    for (const f of MONTHLY_FIELDS) init[f.name] = truck ? String(truck[f.name] || "") : "";
    for (const f of ANNUAL_FIELDS) init[f.name] = truck && truck[f.monthlyKey] ? String(round2(truck[f.monthlyKey] * 12)) : "";
    return init;
  });
  const n = (v: string) => Number(v) || 0;
  const totalMonthly =
    MONTHLY_FIELDS.reduce((s, f) => s + n(costs[f.name]), 0) + ANNUAL_FIELDS.reduce((s, f) => s + n(costs[f.name]) / 12, 0);

  return (
    <form action={formAction} className="grid gap-4">
      {truck && <input type="hidden" name="id" value={truck.id} />}

      <FormSection title={t("identification")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field name="unitNumber" label={t("unitNumber")} error={fieldError("unitNumber")}>
            <Input id="unitNumber" name="unitNumber" defaultValue={truck?.unitNumber} required placeholder="101" />
          </Field>
          <Field name="year" label={t("year")} error={fieldError("year")}>
            <NumberInput id="year" name="year" step="1" defaultValue={truck?.year ?? ""} placeholder="2022" />
          </Field>
          <Field name="make" label={t("make")}>
            <Input id="make" name="make" defaultValue={truck?.make ?? ""} placeholder="Freightliner" />
          </Field>
          <Field name="model" label={t("model")}>
            <Input id="model" name="model" defaultValue={truck?.model ?? ""} placeholder="Cascadia 126" />
          </Field>
          <Field name="vin" label={t("vin")} className="sm:col-span-2">
            <Input id="vin" name="vin" defaultValue={truck?.vin ?? ""} maxLength={17} className="uppercase" />
          </Field>
          <Field name="plate" label={t("plate")}>
            <Input id="plate" name="plate" defaultValue={truck?.plate ?? ""} className="uppercase" />
          </Field>
          <Field name="plateState" label={t("plateState")} error={fieldError("plateState")}>
            <Input id="plateState" name="plateState" defaultValue={truck?.plateState ?? ""} maxLength={2} placeholder="TX" className="uppercase" />
          </Field>
          <Field name="status" label={tc("status")}>
            <Select name="status" defaultValue={truck?.status ?? "ACTIVE"}>
              <SelectTrigger id="status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {ts(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("performance")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="mpg" label={t("mpg")} error={fieldError("mpg")}>
            <NumberInput id="mpg" name="mpg" suffix="MPG" defaultValue={truck?.mpg ?? ""} required placeholder="6.8" />
          </Field>
          <Field name="odometer" label={t("odometer")}>
            <NumberInput id="odometer" name="odometer" step="1" suffix="mi" defaultValue={truck?.odometer ?? ""} />
          </Field>
          <Field name="maintenanceReservePerMile" label={t("maintenanceReserve")} hint={t("maintenanceHint")}>
            <NumberInput
              id="maintenanceReservePerMile"
              name="maintenanceReservePerMile"
              prefix="$"
              suffix={tc("perMile")}
              defaultValue={truck?.maintenanceReservePerMile || ""}
              placeholder="0.18"
            />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("fixedCosts")} description={t("fixedCostsHint")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MONTHLY_FIELDS.map((f) => (
            <Field key={f.name} name={f.name} label={t(f.label)}>
              <NumberInput
                id={f.name}
                name={f.name}
                prefix="$"
                suffix={tc("perMonth")}
                value={costs[f.name]}
                onChange={(e) => setCosts((c) => ({ ...c, [f.name]: e.target.value }))}
              />
            </Field>
          ))}
          {ANNUAL_FIELDS.map((f) => (
            <Field key={f.name} name={f.name} label={t(f.label)} hint={costs[f.name] ? `${formatUsd(n(costs[f.name]) / 12)}${tc("perMonth")}` : undefined}>
              <NumberInput
                id={f.name}
                name={f.name}
                prefix="$"
                suffix={tc("perYear")}
                value={costs[f.name]}
                onChange={(e) => setCosts((c) => ({ ...c, [f.name]: e.target.value }))}
              />
            </Field>
          ))}
        </div>
        <div className="flex items-center justify-between rounded-lg bg-muted px-4 py-3 text-sm">
          <span className="text-muted-foreground">{t("totalFixedMonthly")}</span>
          <span className="font-semibold tabular-nums">{formatUsd(totalMonthly)}</span>
        </div>
      </FormSection>

      <FormSection title={tco("sectionTitle")} description={tco("sectionHint")}>
        <ExpiryFields fields={TRUCK_EXPIRY_FIELDS} values={truck ?? {}} />
      </FormSection>

      <FormSection title={tc("notes")}>
        <Textarea name="notes" defaultValue={truck?.notes ?? ""} rows={3} />
      </FormSection>

      <div className="sticky bottom-0 -mx-3 flex justify-end gap-2 border-t bg-background/90 px-3 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <Button type="button" variant="outline" size="lg" onClick={() => history.back()}>
          {tc("cancel")}
        </Button>
        <Button type="submit" size="lg" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? tc("saving") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
