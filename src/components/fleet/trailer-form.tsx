"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { TRAILER_EXPIRY_FIELDS } from "@/lib/compliance";
import { ExpiryFields } from "@/components/compliance/expiry-fields";
import { Loader2 } from "lucide-react";
import { saveTrailer } from "@/server/actions/fleet";
import type { TrailerDTO } from "@/server/queries/fleet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

const TYPES = ["DRY_VAN", "REEFER", "FLATBED", "STEP_DECK", "CHASSIS_CONTAINER", "TANKER", "CONESTOGA", "OTHER"] as const;
const STATUSES = ["ACTIVE", "IN_SHOP", "INACTIVE", "SOLD"] as const;

export function TrailerForm({ trailer }: { trailer?: TrailerDTO }) {
  const t = useTranslations("trailers");
  const tc = useTranslations("common");
  const tt = useTranslations("enums.trailerType");
  const ts = useTranslations("enums.assetStatus");
  const tco = useTranslations("compliance");
  const [type, setType] = useState<string>(trailer?.type ?? "DRY_VAN");
  const { formAction, pending, fieldError } = useFormAction(saveTrailer, { redirectTo: "/fleet/trailers" });

  return (
    <form action={formAction} className="grid gap-4">
      {trailer && <input type="hidden" name="id" value={trailer.id} />}
      <FormSection title={t("title")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field name="unitNumber" label={t("unitNumber")} error={fieldError("unitNumber")}>
            <Input id="unitNumber" name="unitNumber" defaultValue={trailer?.unitNumber} required placeholder="T-201" />
          </Field>
          <Field name="type" label={t("type")}>
            <Select name="type" value={type} onValueChange={setType}>
              <SelectTrigger id="type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPES.map((v) => (
                  <SelectItem key={v} value={v}>
                    {tt(v)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="year" label={t("year")}>
            <NumberInput id="year" name="year" step="1" defaultValue={trailer?.year ?? ""} />
          </Field>
          <Field name="make" label={t("make")}>
            <Input id="make" name="make" defaultValue={trailer?.make ?? ""} placeholder="Utility" />
          </Field>
          <Field name="vin" label={t("vin")} className="sm:col-span-2">
            <Input id="vin" name="vin" defaultValue={trailer?.vin ?? ""} maxLength={17} className="uppercase" />
          </Field>
          <Field name="plate" label={t("plate")}>
            <Input id="plate" name="plate" defaultValue={trailer?.plate ?? ""} className="uppercase" />
          </Field>
          <Field name="plateState" label={t("plateState")} error={fieldError("plateState")}>
            <Input id="plateState" name="plateState" defaultValue={trailer?.plateState ?? ""} maxLength={2} className="uppercase" />
          </Field>
          <Field name="lengthFt" label={t("lengthFt")}>
            <NumberInput id="lengthFt" name="lengthFt" step="1" suffix="ft" defaultValue={trailer?.lengthFt ?? ""} placeholder="53" />
          </Field>
          <Field name="status" label={tc("status")}>
            <Select name="status" defaultValue={trailer?.status ?? "ACTIVE"}>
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
          <Field name="monthlyPayment" label={t("monthlyPayment")} className="sm:col-span-2">
            <NumberInput id="monthlyPayment" name="monthlyPayment" prefix="$" suffix={tc("perMonth")} defaultValue={trailer?.monthlyPayment || ""} />
          </Field>
          {type === "REEFER" && (
            <Field name="reeferGallonsPerHour" label={t("reeferGph")} hint={t("reeferHint")} className="sm:col-span-2">
              <NumberInput
                id="reeferGallonsPerHour"
                name="reeferGallonsPerHour"
                suffix="gal/hr"
                defaultValue={trailer?.reeferGallonsPerHour ?? ""}
                placeholder="0.8"
              />
            </Field>
          )}
        </div>
      </FormSection>
      <FormSection title={tco("sectionTitle")} description={tco("sectionHint")}>
        <ExpiryFields fields={TRAILER_EXPIRY_FIELDS} values={trailer ?? {}} />
      </FormSection>

      <FormSection title={tc("notes")}>
        <Textarea name="notes" defaultValue={trailer?.notes ?? ""} rows={3} />
      </FormSection>
      <div className="flex justify-end gap-2">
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
