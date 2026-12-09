"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { saveCustomer } from "@/server/actions/customers";
import type { CustomerDTO } from "@/server/queries/customers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

export function CustomerForm({ customer, onDone }: { customer?: CustomerDTO; onDone?: () => void }) {
  const t = useTranslations("customers");
  const tc = useTranslations("common");
  const router = useRouter();
  const [active, setActive] = useState(customer?.active ?? true);
  const { formAction, pending, fieldError } = useFormAction(
    async (prev, fd) => {
      const res = await saveCustomer(prev, fd);
      // Cliente novo: vai direto para a página dele para cadastrar as rotas fixas
      if (!res.ok) return res;
      if (!customer && res.data?.id) router.push(`/customers/${res.data.id}`);
      return { ok: true };
    },
    { onSuccess: onDone },
  );

  return (
    <form action={formAction} className="grid gap-4">
      {customer && <input type="hidden" name="id" value={customer.id} />}
      <input type="hidden" name="active" value={active ? "on" : "off"} />
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <Field name="name" label={t("name")} error={fieldError("name")}>
          <Input id="name" name="name" defaultValue={customer?.name} required placeholder="C.H. Robinson" />
        </Field>
        <Field name="type" label={t("type")}>
          <Select name="type" defaultValue={customer?.type ?? "BROKER"}>
            <SelectTrigger id="type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="BROKER">{t("types.BROKER")}</SelectItem>
              <SelectItem value="SHIPPER">{t("types.SHIPPER")}</SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field name="paymentTermsDays" label={t("terms")} hint={t("termsHint")} error={fieldError("paymentTermsDays")}>
          <NumberInput id="paymentTermsDays" name="paymentTermsDays" step="1" suffix={t("days")} defaultValue={customer?.paymentTermsDays ?? 30} />
        </Field>
        <Field name="defaultFactoringPct" label={t("factoring")} hint={t("factoringHint")}>
          <NumberInput id="defaultFactoringPct" name="defaultFactoringPct" suffix="%" defaultValue={customer?.defaultFactoringPct || ""} />
        </Field>
        <Field name="mcNumber" label={t("mc")}>
          <Input id="mcNumber" name="mcNumber" defaultValue={customer?.mcNumber ?? ""} />
        </Field>
        <Field name="contactName" label={t("contact")}>
          <Input id="contactName" name="contactName" defaultValue={customer?.contactName ?? ""} />
        </Field>
        <Field name="phone" label={t("phone")}>
          <Input id="phone" name="phone" type="tel" defaultValue={customer?.phone ?? ""} />
        </Field>
        <Field name="email" label={t("email")}>
          <Input id="email" name="email" type="email" defaultValue={customer?.email ?? ""} />
        </Field>
      </div>
      <Field name="notes" label={tc("notes")}>
        <Textarea id="notes" name="notes" rows={2} defaultValue={customer?.notes ?? ""} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Switch id="cust-active" checked={active} onCheckedChange={setActive} />
          <Label htmlFor="cust-active" className="font-normal">
            {t("active")}
          </Label>
        </div>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? tc("saving") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
