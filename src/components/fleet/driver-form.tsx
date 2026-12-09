"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { saveDriver } from "@/server/actions/fleet";
import type { DriverDTO } from "@/server/queries/fleet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

const PAY_MODELS = ["PER_MILE", "PERCENT_OF_GROSS", "FLAT_PER_DAY", "FLAT_PER_TRIP"] as const;
type PayModel = (typeof PAY_MODELS)[number];

export function DriverForm({ driver, trucks }: { driver?: DriverDTO; trucks: { id: string; unitNumber: string }[] }) {
  const t = useTranslations("drivers");
  const tc = useTranslations("common");
  const te = useTranslations("enums");
  const [payModel, setPayModel] = useState<PayModel>(driver?.payModel ?? "PER_MILE");
  const [active, setActive] = useState(driver?.active ?? true);
  const { formAction, pending, fieldError } = useFormAction(saveDriver, { redirectTo: "/fleet/drivers" });

  return (
    <form action={formAction} className="grid gap-4">
      {driver && <input type="hidden" name="id" value={driver.id} />}
      <input type="hidden" name="active" value={active ? "on" : "off"} />

      <FormSection title={t("title")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field name="firstName" label={t("firstName")} error={fieldError("firstName")}>
            <Input id="firstName" name="firstName" defaultValue={driver?.firstName} required autoComplete="off" />
          </Field>
          <Field name="lastName" label={t("lastName")} error={fieldError("lastName")}>
            <Input id="lastName" name="lastName" defaultValue={driver?.lastName} required autoComplete="off" />
          </Field>
          <Field name="phone" label={t("phone")}>
            <Input id="phone" name="phone" type="tel" defaultValue={driver?.phone ?? ""} />
          </Field>
          <Field name="email" label={t("email")}>
            <Input id="email" name="email" type="email" defaultValue={driver?.email ?? ""} />
          </Field>
          <Field name="type" label={t("type")}>
            <Select name="type" defaultValue={driver?.type ?? "COMPANY_DRIVER"}>
              <SelectTrigger id="type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["COMPANY_DRIVER", "OWNER_OPERATOR"] as const).map((v) => (
                  <SelectItem key={v} value={v}>
                    {te(`driverType.${v}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="defaultTruckId" label={t("defaultTruck")}>
            <Select name="defaultTruckId" defaultValue={driver?.defaultTruckId ?? "none"}>
              <SelectTrigger id="defaultTruckId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{tc("none")}</SelectItem>
                {trucks.map((tr) => (
                  <SelectItem key={tr.id} value={tr.id}>
                    {tr.unitNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="hiredAt" label={t("hiredAt")}>
            <Input id="hiredAt" name="hiredAt" type="date" defaultValue={driver?.hiredAt ?? ""} />
          </Field>
          <div className="flex items-end gap-3 pb-1.5">
            <Switch id="active-switch" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="active-switch">{t("active")}</Label>
          </div>
          <Field name="cdlNumber" label={t("cdlNumber")}>
            <Input id="cdlNumber" name="cdlNumber" defaultValue={driver?.cdlNumber ?? ""} className="uppercase" />
          </Field>
          <Field name="cdlState" label={t("cdlState")} error={fieldError("cdlState")}>
            <Input id="cdlState" name="cdlState" defaultValue={driver?.cdlState ?? ""} maxLength={2} className="uppercase" />
          </Field>
          <Field name="cdlExpiresAt" label={t("cdlExpiresAt")}>
            <Input id="cdlExpiresAt" name="cdlExpiresAt" type="date" defaultValue={driver?.cdlExpiresAt ?? ""} />
          </Field>
          <Field name="medicalExpiresAt" label={t("medicalExpiresAt")}>
            <Input id="medicalExpiresAt" name="medicalExpiresAt" type="date" defaultValue={driver?.medicalExpiresAt ?? ""} />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("compensation")}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field name="payModel" label={t("payModel")}>
            <Select name="payModel" value={payModel} onValueChange={(v) => setPayModel(v as PayModel)}>
              <SelectTrigger id="payModel" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAY_MODELS.map((v) => (
                  <SelectItem key={v} value={v}>
                    {te(`payModel.${v}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {payModel === "PER_MILE" && (
            <>
              <Field name="payPerLoadedMile" label={t("payPerLoadedMile")} error={fieldError("payPerLoadedMile")}>
                <NumberInput id="payPerLoadedMile" name="payPerLoadedMile" prefix="$" suffix={tc("perMile")} defaultValue={driver?.payPerLoadedMile ?? ""} placeholder="0.65" />
              </Field>
              <Field name="payPerEmptyMile" label={t("payPerEmptyMile")} hint={t("payPerEmptyHint")}>
                <NumberInput id="payPerEmptyMile" name="payPerEmptyMile" prefix="$" suffix={tc("perMile")} defaultValue={driver?.payPerEmptyMile ?? ""} placeholder="0.50" />
              </Field>
            </>
          )}
          {payModel === "PERCENT_OF_GROSS" && (
            <Field name="payPercentOfGross" label={t("payPercentOfGross")} error={fieldError("payPercentOfGross")}>
              <NumberInput id="payPercentOfGross" name="payPercentOfGross" suffix="%" defaultValue={driver?.payPercentOfGross ?? ""} placeholder="28" />
            </Field>
          )}
          {(payModel === "FLAT_PER_DAY" || payModel === "FLAT_PER_TRIP") && (
            <Field
              name="payFlatAmount"
              label={payModel === "FLAT_PER_DAY" ? t("payFlatPerDay") : t("payFlatPerTrip")}
              error={fieldError("payFlatAmount")}
            >
              <NumberInput
                id="payFlatAmount"
                name="payFlatAmount"
                prefix="$"
                suffix={payModel === "FLAT_PER_DAY" ? tc("perDay") : undefined}
                defaultValue={driver?.payFlatAmount ?? ""}
              />
            </Field>
          )}
        </div>
      </FormSection>

      <FormSection title={tc("notes")}>
        <Textarea name="notes" defaultValue={driver?.notes ?? ""} rows={3} />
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
