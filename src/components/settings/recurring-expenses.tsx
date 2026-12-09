"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CalendarPlus, Import, Loader2, Plus } from "lucide-react";
import { EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { formatUsd } from "@/lib/format";
import { generateRecurringForMonth, importTruckFixedCosts, saveRecurring, toggleRecurring, deleteRecurring } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { DeleteButton } from "@/components/forms/delete-button";
import { useFormAction } from "@/components/forms/use-form-action";

interface Item {
  id: string;
  category: string;
  description: string;
  amount: number;
  dayOfMonth: number;
  active: boolean;
  truckUnit: string | null;
}

export function RecurringExpenses({ items, trucks }: { items: Item[]; trucks: { id: string; unitNumber: string }[] }) {
  const t = useTranslations("settings");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [importTruck, setImportTruck] = useState(trucks[0]?.id ?? "");
  const { formAction, pending: saving, fieldError } = useFormAction(saveRecurring, { onSuccess: () => formRef.current?.reset() });

  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = new Intl.DateTimeFormat(locale === "pt" ? "pt-BR" : "en-US", { month: "long", year: "numeric" }).format(now);

  const run = <T,>(fn: () => Promise<{ ok: boolean; error?: string; data?: T }>, onOk: (data?: T) => void) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        onOk(res.data);
        router.refresh();
      } else toast.error(tAll((res.error ?? "common.error") as never));
    });

  const total = items.filter((i) => i.active).reduce((s, i) => s + i.amount, 0);

  return (
    <FormSection title={t("recurring")} description={t("recurringHint")}>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            run(
              () => generateRecurringForMonth(month),
              (d: { count: number } | undefined) => toast.success(t("generated", { count: d?.count ?? 0 })),
            )
          }
        >
          {pending ? <Loader2 className="animate-spin" /> : <CalendarPlus />}
          {t("generateMonth", { month: monthLabel })}
        </Button>
        {trucks.length > 0 && (
          <div className="flex items-center gap-2">
            <Select value={importTruck} onValueChange={setImportTruck}>
              <SelectTrigger className="w-28" aria-label={t("fromTruck")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {trucks.map((tr) => (
                  <SelectItem key={tr.id} value={tr.id}>
                    {tr.unitNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              disabled={pending || !importTruck}
              onClick={() =>
                run(
                  () => importTruckFixedCosts(importTruck),
                  (d: { count: number } | undefined) => toast.success(t("fromTruckDone", { count: d?.count ?? 0 })),
                )
              }
            >
              <Import /> {t("fromTruck")}
            </Button>
          </div>
        )}
      </div>

      <form ref={formRef} action={formAction} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.5fr_120px_80px_110px_auto]">
        <Field name="category" label={tAll("transactions.category")}>
          <Select name="category" defaultValue="INSURANCE">
            <SelectTrigger id="category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {EXPENSE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {tAll(`enums.category.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="description" label={tAll("transactions.description")} error={fieldError("description")}>
          <Input id="description" name="description" required placeholder="Office rent" />
        </Field>
        <Field name="amount" label={tAll("transactions.amount")} error={fieldError("amount")}>
          <NumberInput id="amount" name="amount" prefix="$" required />
        </Field>
        <Field name="dayOfMonth" label={t("dayOfMonth")} error={fieldError("dayOfMonth")}>
          <NumberInput id="dayOfMonth" name="dayOfMonth" step="1" defaultValue={1} max={28} min={1} />
        </Field>
        <Field name="truckId" label={tAll("transactions.truck")}>
          <Select name="truckId" defaultValue="none">
            <SelectTrigger id="truckId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{tAll("dashboard.overhead")}</SelectItem>
              {trucks.map((tr) => (
                <SelectItem key={tr.id} value={tr.id}>
                  {tr.unitNumber}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Button type="submit" variant="secondary" disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : <Plus />} {t("addRecurring")}
        </Button>
      </form>

      {items.length > 0 && (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("active")}</TableHead>
              <TableHead>{tAll("transactions.description")}</TableHead>
              <TableHead>{tAll("transactions.category")}</TableHead>
              <TableHead>{tAll("transactions.truck")}</TableHead>
              <TableHead className="text-right">{t("dayOfMonth")}</TableHead>
              <TableHead className="text-right">{tAll("transactions.amount")}</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((i) => (
              <TableRow key={i.id} className={i.active ? "" : "opacity-50"}>
                <TableCell>
                  <Switch
                    checked={i.active}
                    disabled={pending}
                    aria-label={t("active")}
                    onCheckedChange={(v) => run(() => toggleRecurring(i.id, v), () => undefined)}
                  />
                </TableCell>
                <TableCell>{i.description}</TableCell>
                <TableCell className="whitespace-nowrap">{tAll(`enums.category.${i.category}` as never)}</TableCell>
                <TableCell>{i.truckUnit ?? tAll("dashboard.overhead")}</TableCell>
                <TableCell className="text-right">{i.dayOfMonth}</TableCell>
                <TableCell className="text-right font-medium">{formatUsd(i.amount)}</TableCell>
                <TableCell>
                  <DeleteButton action={deleteRecurring.bind(null, i.id)} iconOnly />
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell colSpan={5} className="text-right text-muted-foreground">
                {tAll("common.total")}
                {tAll("common.perMonth")}
              </TableCell>
              <TableCell className="text-right font-semibold">{formatUsd(total)}</TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
      )}
    </FormSection>
  );
}
