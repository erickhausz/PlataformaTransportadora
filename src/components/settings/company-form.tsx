"use client";

import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { saveCompanySettings } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CompanyLogo } from "./company-logo";
import { AUTO_APPROVE_CATEGORIES } from "@/lib/finance/auto-approve";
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
  hasLogo: boolean;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  billingEmail: string | null;
  ein: string | null;
  remitToFactoring: boolean;
  remitToName: string | null;
  remitToAddress: string | null;
  paymentInstructions: string | null;
  autoApproveSmallExpenses: boolean;
  autoApproveMaxAmount: number;
  autoApproveCategories: string[];
}

export function CompanyForm({ company }: { company: CompanySettingsDTO }) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const te = useTranslations("enums.allocation");
  const tCat = useTranslations("enums.category");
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

      <FormSection title={t("billing.title")} description={t("billing.hint")}>
        <CompanyLogo hasLogo={company.hasLogo} />
        <div className="grid gap-4 sm:grid-cols-6">
          <Field name="addressLine1" label={t("billing.address1")} className="sm:col-span-3">
            <Input id="addressLine1" name="addressLine1" defaultValue={company.addressLine1 ?? ""} placeholder="1200 Commerce St, Suite 300" />
          </Field>
          <Field name="addressLine2" label={t("billing.address2")} className="sm:col-span-3">
            <Input id="addressLine2" name="addressLine2" defaultValue={company.addressLine2 ?? ""} />
          </Field>
          <Field name="city" label={t("billing.city")} className="sm:col-span-3">
            <Input id="city" name="city" defaultValue={company.city ?? ""} />
          </Field>
          <Field name="state" label={t("billing.state")} error={fieldError("state")}>
            <Input id="state" name="state" maxLength={2} defaultValue={company.state ?? ""} placeholder="TX" />
          </Field>
          <Field name="zip" label={t("billing.zip")} className="sm:col-span-2">
            <Input id="zip" name="zip" defaultValue={company.zip ?? ""} />
          </Field>
          <Field name="phone" label={t("billing.phone")} className="sm:col-span-2">
            <Input id="phone" name="phone" type="tel" defaultValue={company.phone ?? ""} />
          </Field>
          <Field name="billingEmail" label={t("billing.email")} error={fieldError("billingEmail")} className="sm:col-span-2">
            <Input id="billingEmail" name="billingEmail" type="email" defaultValue={company.billingEmail ?? ""} placeholder="billing@company.com" />
          </Field>
          <Field name="ein" label={t("billing.ein")} error={fieldError("ein")} className="sm:col-span-2">
            <Input id="ein" name="ein" defaultValue={company.ein ?? ""} placeholder="12-3456789" />
          </Field>
        </div>
        <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch id="remitToFactoring" name="remitToFactoring" defaultChecked={company.remitToFactoring} />
            <label htmlFor="remitToFactoring" className="text-sm">
              <span className="font-medium">{t("billing.remitFactoring")}</span>
              <span className="block text-xs text-muted-foreground">{t("billing.remitFactoringHint")}</span>
            </label>
          </div>
          <Field name="remitToName" label={t("billing.remitName")} hint={t("billing.remitNameHint")}>
            <Input id="remitToName" name="remitToName" defaultValue={company.remitToName ?? ""} />
          </Field>
          <Field name="remitToAddress" label={t("billing.remitAddress")}>
            <Textarea id="remitToAddress" name="remitToAddress" rows={2} defaultValue={company.remitToAddress ?? ""} />
          </Field>
          <Field name="paymentInstructions" label={t("billing.instructions")} hint={t("billing.instructionsHint")} className="sm:col-span-2">
            <Textarea id="paymentInstructions" name="paymentInstructions" rows={3} defaultValue={company.paymentInstructions ?? ""} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("fastTrack.title")} description={t("fastTrack.hint")}>
        <div className="flex items-center gap-3">
          <Switch id="autoApproveSmallExpenses" name="autoApproveSmallExpenses" defaultChecked={company.autoApproveSmallExpenses} />
          <label htmlFor="autoApproveSmallExpenses" className="text-sm font-medium">
            {t("fastTrack.enable")}
          </label>
        </div>
        <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
          <Field name="autoApproveMaxAmount" label={t("fastTrack.maxAmount")} error={fieldError("autoApproveMaxAmount")}>
            <NumberInput id="autoApproveMaxAmount" name="autoApproveMaxAmount" prefix="$" defaultValue={company.autoApproveMaxAmount} />
          </Field>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t("fastTrack.categories")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {AUTO_APPROVE_CATEGORIES.map((c) => (
                <label key={c} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="autoApproveCategories" value={c} defaultChecked={company.autoApproveCategories.includes(c)} className="size-4 accent-primary" />
                  {tCat(c)}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("fastTrack.neverHint")}</p>
          </fieldset>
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
