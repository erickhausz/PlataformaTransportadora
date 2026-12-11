"use client";

import { useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Fuel, Loader2, Plus } from "lucide-react";
import { formatDate, formatRate } from "@/lib/format";
import { addDieselPrice, deleteDieselPrice } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { DeleteButton } from "@/components/forms/delete-button";
import { useFormAction } from "@/components/forms/use-form-action";
import { DieselSyncButton } from "@/components/shared/diesel-sync-button";
import { intlLocale } from "@/i18n/config";

export function DieselPrices({ prices, lastSync }: { lastSync: string | null; prices: { id: string; date: string; price: number; region: string | null; source: string | null }[] }) {
  const t = useTranslations("settings");
  const td = useTranslations("diesel");
  const tc = useTranslations("common");
  const locale = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const { formAction, pending, fieldError } = useFormAction(addDieselPrice, { onSuccess: () => formRef.current?.reset() });

  return (
    <FormSection title={t("diesel")} description={t("dieselHint")}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
        <p className="text-sm text-muted-foreground">
          {lastSync
            ? td("lastSync", { when: new Date(lastSync).toLocaleString(intlLocale(locale), { dateStyle: "medium", timeStyle: "short" }) })
            : td("neverSynced")}
        </p>
        <DieselSyncButton />
      </div>
      <form ref={formRef} action={formAction} className="grid items-end gap-3 sm:grid-cols-[150px_130px_1fr_1fr_auto]">
        <Field name="effectiveDate" label={t("dieselDate")} error={fieldError("effectiveDate")}>
          <Input id="effectiveDate" name="effectiveDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required />
        </Field>
        <Field name="pricePerGallon" label={t("dieselPrice")} error={fieldError("pricePerGallon")}>
          <NumberInput id="pricePerGallon" name="pricePerGallon" prefix="$" required placeholder="3.85" />
        </Field>
        <Field name="region" label={t("region")}>
          <Input id="region" name="region" placeholder="US Average" />
        </Field>
        <Field name="source" label={t("source")}>
          <Input id="source" name="source" placeholder="EIA" />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Plus />} {t("addDiesel")}
        </Button>
      </form>

      {prices.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("dieselDate")}</TableHead>
              <TableHead className="text-right">{t("dieselPrice")}</TableHead>
              <TableHead>{t("region")}</TableHead>
              <TableHead>{t("source")}</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {prices.map((p, i) => (
              <TableRow key={p.id}>
                <TableCell className="whitespace-nowrap">
                  {i === 0 && <Fuel className="mr-1.5 inline size-3.5 text-primary" />}
                  {formatDate(p.date, locale)}
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatRate(p.price)}
                  {tc("perGallon")}
                </TableCell>
                <TableCell>{p.region ?? "—"}</TableCell>
                <TableCell>{p.source ?? "—"}</TableCell>
                <TableCell>
                  <DeleteButton action={deleteDieselPrice.bind(null, p.id)} iconOnly />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </FormSection>
  );
}
