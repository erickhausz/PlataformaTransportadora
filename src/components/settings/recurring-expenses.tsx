"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CalendarPlus, Import, Loader2, Pencil, Plus } from "lucide-react";
import { EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { formatUsd } from "@/lib/format";
import { generateRecurringForMonth, importTruckFixedCosts, saveRecurring, toggleRecurring, deleteRecurring } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, FormSection, NumberInput } from "@/components/forms/field";
import { DeleteButton } from "@/components/forms/delete-button";
import { useFormAction } from "@/components/forms/use-form-action";
import { intlLocale } from "@/i18n/config";

interface Item {
  id: string;
  category: string;
  description: string;
  amount: number;
  dayOfMonth: number;
  active: boolean;
  truckUnit: string | null;
  truckId: string | null;
  vendor: string | null;
}

/** Edição do custo recorrente (ex.: seguro reajustado, parcela renegociada). */
function EditRecurringDialog({ item, trucks, onClose }: { item: Item; trucks: { id: string; unitNumber: string }[]; onClose: () => void }) {
  const t = useTranslations("settings");
  const tAll = useTranslations();
  const [applyToOpen, setApplyToOpen] = useState(true);
  const { formAction, pending, fieldError } = useFormAction(
    async (prev, fd) => {
      const res = await saveRecurring(prev, fd);
      if (!res.ok) return res;
      toast.success(res.data?.updated ? t("recurringUpdatedOpen", { count: res.data.updated }) : t("recurringUpdated"));
      return { ok: true };
    },
    { onSuccess: onClose, successMessage: "" },
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("editRecurring")}</DialogTitle>
          <DialogDescription>{item.description}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          <input type="hidden" name="id" value={item.id} />
          <input type="hidden" name="applyToOpen" value={applyToOpen ? "on" : "off"} />
          <input type="hidden" name="vendor" value={item.vendor ?? ""} />
          <Field name="edit-category" label={tAll("transactions.category")}>
            <Select name="category" defaultValue={item.category}>
              <SelectTrigger id="edit-category" className="w-full">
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
            <Input id="edit-description" name="description" defaultValue={item.description} required />
          </Field>
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <Field name="amount" label={tAll("transactions.amount")} error={fieldError("amount")}>
              <NumberInput id="edit-amount" name="amount" prefix="$" defaultValue={item.amount} required autoFocus />
            </Field>
            <Field name="dayOfMonth" label={t("dayOfMonth")} error={fieldError("dayOfMonth")}>
              <NumberInput id="edit-day" name="dayOfMonth" step="1" min={1} max={28} defaultValue={item.dayOfMonth} />
            </Field>
          </div>
          <Field name="edit-truck" label={tAll("transactions.truck")}>
            <Select name="truckId" defaultValue={item.truckId ?? "none"}>
              <SelectTrigger id="edit-truck" className="w-full">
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
          <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3">
            <Checkbox id="apply-open" checked={applyToOpen} onCheckedChange={(v) => setApplyToOpen(v === true)} className="mt-0.5" />
            <Label htmlFor="apply-open" className="grid gap-0.5 font-normal">
              <span className="font-medium">{t("applyToOpen")}</span>
              <span className="text-xs text-muted-foreground">{t("applyToOpenHint")}</span>
            </Label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {tAll("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />} {tAll("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RecurringExpenses({ items, trucks }: { items: Item[]; trucks: { id: string; unitNumber: string }[] }) {
  const t = useTranslations("settings");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [importTruck, setImportTruck] = useState(trucks[0]?.id ?? "");
  const [editing, setEditing] = useState<Item | null>(null);
  const { formAction, pending: saving, fieldError } = useFormAction(
    async (prev, fd) => {
      const res = await saveRecurring(prev, fd);
      return res.ok ? { ok: true } : res;
    },
    { onSuccess: () => formRef.current?.reset() },
  );

  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const monthLabel = new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric" }).format(now);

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
              <TableHead className="w-20" />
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
                  <div className="flex items-center justify-end gap-1">
                    <Button size="icon-sm" variant="ghost" onClick={() => setEditing(i)} aria-label={tAll("common.edit")}>
                      <Pencil />
                    </Button>
                    <DeleteButton action={deleteRecurring.bind(null, i.id)} iconOnly />
                  </div>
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
      {editing && <EditRecurringDialog key={editing.id} item={editing} trucks={trucks} onClose={() => setEditing(null)} />}
    </FormSection>
  );
}
