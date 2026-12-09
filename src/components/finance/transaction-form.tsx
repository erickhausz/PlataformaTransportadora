"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import type { TransactionCategory, TransactionType } from "@/generated/prisma/enums";
import { categoriesFor } from "@/lib/finance/categories";
import { saveTransaction } from "@/server/actions/transactions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

export interface TxDTO {
  id: string;
  type: TransactionType;
  category: TransactionCategory;
  status: "PROJECTED" | "CONFIRMED" | "VOID";
  date: string;
  paidAt: string | null;
  dueDate: string | null;
  amount: number;
  description: string;
  vendor: string | null;
  reference: string | null;
  channel: string | null;
  truckId: string | null;
  trailerId: string | null;
  driverId: string | null;
  cardId: string | null;
  gallons: number | null;
  fuelState: string | null;
}

export interface TxOptions {
  trucks: { id: string; label: string }[];
  trailers: { id: string; label: string }[];
  drivers: { id: string; label: string }[];
  cards: { id: string; label: string; closingDay: number; dueDay: number }[];
}

const CHANNELS = ["DIRECT", "FACTORING", "ACH", "CHECK", "CARD", "CASH", "OTHER"] as const;
const NONE = "none";

export function TransactionForm({ tx, options, onDone }: { tx?: TxDTO; options: TxOptions; onDone: () => void }) {
  const t = useTranslations("transactions");
  const tc = useTranslations("common");
  const te = useTranslations("enums");
  const [type, setType] = useState<TransactionType>(tx?.type ?? "EXPENSE");
  const [category, setCategory] = useState<TransactionCategory>(tx?.category ?? (type === "INCOME" ? "FREIGHT_REVENUE" : "FUEL"));
  const { formAction, pending, fieldError } = useFormAction(saveTransaction, { onSuccess: onDone });

  const cats = categoriesFor(type);
  const [channel, setChannel] = useState<string>(tx?.channel ?? NONE);
  const [cardId, setCardId] = useState<string>(tx?.cardId ?? options.cards[0]?.id ?? NONE);
  const selectedCard = options.cards.find((c) => c.id === cardId);
  const usesCard = channel === "CARD" && options.cards.length > 0;

  return (
    <form action={formAction} className="grid gap-4">
      {tx && <input type="hidden" name="id" value={tx.id} />}

      <Tabs
        value={type}
        onValueChange={(v) => {
          const next = v as TransactionType;
          setType(next);
          setCategory(categoriesFor(next)[0]);
        }}
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="EXPENSE">{te("txType.EXPENSE")}</TabsTrigger>
          <TabsTrigger value="INCOME">{te("txType.INCOME")}</TabsTrigger>
        </TabsList>
      </Tabs>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="category" label={t("category")}>
          <Select name="category" value={category} onValueChange={(v) => setCategory(v as TransactionCategory)}>
            <SelectTrigger id="category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {cats.map((c) => (
                <SelectItem key={c} value={c}>
                  {te(`category.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="amount" label={t("amount")} error={fieldError("amount")}>
          <NumberInput id="amount" name="amount" prefix="$" defaultValue={tx?.amount ?? ""} required autoFocus />
        </Field>
        <Field name="description" label={t("description")} error={fieldError("description")} className="sm:col-span-2">
          <Input id="description" name="description" defaultValue={tx?.description ?? ""} required />
        </Field>
        <Field name="date" label={t("date")} error={fieldError("date")}>
          <Input id="date" name="date" type="date" defaultValue={tx?.date ?? new Date().toISOString().slice(0, 10)} required />
        </Field>
        <Field name="status" label={t("status")}>
          <Select name="status" defaultValue={tx?.status ?? "CONFIRMED"}>
            <SelectTrigger id="status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["CONFIRMED", "PROJECTED", "VOID"] as const).map((s) => (
                <SelectItem key={s} value={s}>
                  {te(`txStatus.${s}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="truckId" label={t("truck")} hint={t("overheadHint")}>
          <Select name="truckId" defaultValue={tx?.truckId ?? NONE}>
            <SelectTrigger id="truckId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("overhead")}</SelectItem>
              {options.trucks.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="channel" label={t("channel")}>
          <Select name="channel" value={channel} onValueChange={setChannel}>
            <SelectTrigger id="channel" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>—</SelectItem>
              {CHANNELS.map((c) => (
                <SelectItem key={c} value={c}>
                  {te(`channel.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {usesCard && (
          <Field
            name="cardId"
            label={t("creditCard")}
            hint={selectedCard ? t("cardCycleHint", { closing: selectedCard.closingDay, due: selectedCard.dueDay }) : undefined}
            className="sm:col-span-2"
          >
            <Select name="cardId" value={cardId} onValueChange={setCardId}>
              <SelectTrigger id="cardId" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>{t("cardNone")}</SelectItem>
                {options.cards.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
        <Field name="trailerId" label={t("trailer")}>
          <Select name="trailerId" defaultValue={tx?.trailerId ?? NONE}>
            <SelectTrigger id="trailerId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>—</SelectItem>
              {options.trailers.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="driverId" label={t("driver")}>
          <Select name="driverId" defaultValue={tx?.driverId ?? NONE}>
            <SelectTrigger id="driverId" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>—</SelectItem>
              {options.drivers.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field name="vendor" label={t("vendor")}>
          <Input id="vendor" name="vendor" defaultValue={tx?.vendor ?? ""} />
        </Field>
        <Field name="reference" label={t("reference")}>
          <Input id="reference" name="reference" defaultValue={tx?.reference ?? ""} />
        </Field>
        <Field name="dueDate" label={t("dueDate")}>
          <Input id="dueDate" name="dueDate" type="date" defaultValue={tx?.dueDate ?? ""} />
        </Field>
        <Field name="paidAt" label={t("paidAt")} hint={t("paidAtHint")}>
          <Input id="paidAt" name="paidAt" type="date" defaultValue={tx?.paidAt ?? ""} />
        </Field>
        {category === "FUEL" && (
          <>
            <Field name="gallons" label={t("gallons")}>
              <NumberInput id="gallons" name="gallons" suffix="gal" defaultValue={tx?.gallons ?? ""} />
            </Field>
            <Field name="fuelState" label={t("fuelState")} error={fieldError("fuelState")}>
              <Input id="fuelState" name="fuelState" maxLength={2} className="uppercase" defaultValue={tx?.fuelState ?? ""} placeholder="TX" />
            </Field>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? tc("saving") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
