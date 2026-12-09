"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { saveCompanySettings } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

export interface CompanySettingsDTO {
  name: string;
  usdotNumber: string | null;
  mcNumber: string | null;
  fixedCostAllocation: "PER_DAY" | "PER_MILE";
  operatingDaysPerMonth: number;
  expectedMilesPerMonth: number;
  avgMilesPerDay: number;
  greenMarginPct: number;
  yellowMarginPct: number;
  defaultDispatchPct: number;
  defaultFactoringPct: number;
}

export function CompanyForm({ company }: { company: CompanySettingsDTO }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const te = useTranslations("enums.allocation");
  const { formAction, pending, fieldError } = useFormAction(saveCompanySettings);

  return (
    <form action={formAction} className="grid gap-4">
      <FormSection title={t("company")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field name="name" label={t("companyName")} error={fieldError("name")}>
            <Input id="name" name="name" defaultValue={company.name} required />
          </Field>
          <Field name="usdotNumber" label={t("usdot")}>
            <Input id="usdotNumber" name="usdotNumber" defaultValue={company.usdotNumber ?? ""} />
          </Field>
          <Field name="mcNumber" label={t("mc")}>
            <Input id="mcNumber" name="mcNumber" defaultValue={company.mcNumber ?? ""} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("calculator")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field name="fixedCostAllocation" label={t("allocation")} hint={t("allocationHint")} className="sm:col-span-2">
            <Select name="fixedCostAllocation" defaultValue={company.fixedCostAllocation}>
              <SelectTrigger id="fixedCostAllocation" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PER_DAY">{te("PER_DAY")}</SelectItem>
                <SelectItem value="PER_MILE">{te("PER_MILE")}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field name="operatingDaysPerMonth" label={t("operatingDays")} error={fieldError("operatingDaysPerMonth")}>
            <NumberInput id="operatingDaysPerMonth" name="operatingDaysPerMonth" step="1" defaultValue={company.operatingDaysPerMonth} />
          </Field>
          <Field name="expectedMilesPerMonth" label={t("expectedMiles")} error={fieldError("expectedMilesPerMonth")}>
            <NumberInput id="expectedMilesPerMonth" name="expectedMilesPerMonth" step="1" suffix="mi" defaultValue={company.expectedMilesPerMonth} />
          </Field>
          <Field name="avgMilesPerDay" label={t("avgMilesPerDay")} error={fieldError("avgMilesPerDay")}>
            <NumberInput id="avgMilesPerDay" name="avgMilesPerDay" step="1" suffix="mi" defaultValue={company.avgMilesPerDay} />
          </Field>
          <Field name="greenMarginPct" label={t("greenMargin")} error={fieldError("greenMarginPct")}>
            <NumberInput id="greenMarginPct" name="greenMarginPct" suffix="%" defaultValue={company.greenMarginPct} />
          </Field>
          <Field name="yellowMarginPct" label={t("yellowMargin")} error={fieldError("yellowMarginPct")}>
            <NumberInput id="yellowMarginPct" name="yellowMarginPct" suffix="%" defaultValue={company.yellowMarginPct} />
          </Field>
          <Field name="defaultDispatchPct" label={t("defaultDispatch")}>
            <NumberInput id="defaultDispatchPct" name="defaultDispatchPct" suffix="%" defaultValue={company.defaultDispatchPct} />
          </Field>
          <Field name="defaultFactoringPct" label={t("defaultFactoring")}>
            <NumberInput id="defaultFactoringPct" name="defaultFactoringPct" suffix="%" defaultValue={company.defaultFactoringPct} />
          </Field>
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {pending ? tc("saving") : tc("save")}
          </Button>
        </div>
      </FormSection>
    </form>
  );
}
