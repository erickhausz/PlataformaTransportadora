"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { TransactionCategory, TransactionType } from "@/generated/prisma/enums";
import { categoriesFor } from "@/lib/finance/categories";
import { cn } from "@/lib/utils";
import { saveTransaction } from "@/server/actions/transactions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";
import { ReceiptDropzone, type ScanResult, type UploadedReceipt } from "./receipt-dropzone";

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
  pricePerGallon: number | null;
  receiptPath: string | null;
  receiptName: string | null;
  receiptMime: string | null;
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
  const tr = useTranslations("receipts");
  const tc = useTranslations("common");
  const te = useTranslations("enums");
  const [type, setType] = useState<TransactionType>(tx?.type ?? "EXPENSE");
  const [category, setCategory] = useState<TransactionCategory>(tx?.category ?? (type === "INCOME" ? "FREIGHT_REVENUE" : "FUEL"));
  const { formAction, pending, fieldError } = useFormAction(saveTransaction, { onSuccess: onDone });

  // Valores dos campos: começam no lançamento e são substituídos pela leitura do recibo.
  // `version` remonta os campos não controlados para refletir o preenchimento automático.
  const [draft, setDraft] = useState({
    amount: tx?.amount ? String(tx.amount) : "",
    description: tx?.description ?? "",
    date: tx?.date ?? new Date().toISOString().slice(0, 10),
    vendor: tx?.vendor ?? "",
    gallons: tx?.gallons ? String(tx.gallons) : "",
    fuelState: tx?.fuelState ?? "",
    pricePerGallon: tx?.pricePerGallon ? String(tx.pricePerGallon) : "",
  });
  const [version, setVersion] = useState(0);
  const [receipt, setReceipt] = useState<UploadedReceipt | null>(
    tx?.receiptPath ? { path: tx.receiptPath, name: tx.receiptName ?? "receipt", mime: tx.receiptMime ?? "" } : null,
  );
  const [scan, setScan] = useState<ScanResult | null>(null);
  // Campos que a IA preencheu: destacados para o usuário revisar antes de salvar
  const [filled, setFilled] = useState<Set<string>>(new Set());
  const aiClass = (name: string) => (filled.has(name) ? "ring-2 ring-primary/40" : undefined);

  const applyScan = (r: ScanResult) => {
    const next = { ...draft };
    const got = new Set<string>();
    if (r.totalAmount) (next.amount = String(r.totalAmount)), got.add("amount");
    if (r.date) (next.date = r.date), got.add("date");
    if (r.vendor) (next.vendor = r.vendor), got.add("vendor");
    if (r.summary || r.vendor) (next.description = [r.summary, r.vendor && !r.summary ? r.vendor : null].filter(Boolean).join(" · ")), got.add("description");
    if (r.isFuel) {
      if (r.gallons) (next.gallons = String(r.gallons)), got.add("gallons");
      if (r.state) (next.fuelState = r.state), got.add("fuelState");
      if (r.pricePerGallon) (next.pricePerGallon = String(r.pricePerGallon)), got.add("pricePerGallon");
    }
    setType("EXPENSE");
    const cat = (r.isFuel ? "FUEL" : r.category) as TransactionCategory;
    if ((categoriesFor("EXPENSE") as readonly string[]).includes(cat)) (setCategory(cat), got.add("category"));
    setDraft(next);
    setFilled(got);
    setVersion((v) => v + 1);
  };

  const cats = categoriesFor(type);
  const [channel, setChannel] = useState<string>(tx?.channel ?? NONE);
  const [cardId, setCardId] = useState<string>(tx?.cardId ?? options.cards[0]?.id ?? NONE);
  const selectedCard = options.cards.find((c) => c.id === cardId);
  const usesCard = channel === "CARD" && options.cards.length > 0;

  return (
    <form action={formAction} className="grid gap-4">
      {tx && <input type="hidden" name="id" value={tx.id} />}
      <input type="hidden" name="receiptPath" value={receipt?.path ?? ""} />
      <input type="hidden" name="receiptName" value={receipt?.name ?? ""} />
      <input type="hidden" name="receiptMime" value={receipt?.mime ?? ""} />
      <input type="hidden" name="receiptScan" value={scan ? JSON.stringify(scan) : ""} />

      {type === "EXPENSE" && (
        <div className="grid gap-2">
          <ReceiptDropzone
            receipt={receipt}
            onClear={() => {
              setReceipt(null);
              setScan(null);
              setFilled(new Set());
            }}
            onUploaded={(file, result, info) => {
              setReceipt(file);
              setScan(result);
              if (result) {
                applyScan(result);
                toast.success(tr("scanned"));
              } else if (!info.scanEnabled) toast.info(tr("noAi"));
              else if (info.scanError) toast.warning(tr("scanFailed"));
            }}
          />
          {scan && (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="mt-px size-3.5 shrink-0 text-primary" />
              {tr("reviewHint")}
              {scan.confidence !== null && scan.confidence < 0.6 && <strong className="text-status-critical"> {tr("lowConfidence")}</strong>}
            </p>
          )}
        </div>
      )}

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

      <div key={version} className="grid gap-4 sm:grid-cols-2">
        <Field name="category" label={t("category")}>
          <Select name="category" value={category} onValueChange={(v) => setCategory(v as TransactionCategory)}>
            <SelectTrigger id="category" className={cn("w-full", aiClass("category"))}>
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
          <NumberInput id="amount" name="amount" prefix="$" defaultValue={draft.amount} required className={aiClass("amount")} />
        </Field>
        <Field name="description" label={t("description")} error={fieldError("description")} className="sm:col-span-2">
          <Input id="description" name="description" defaultValue={draft.description} required className={aiClass("description")} />
        </Field>
        <Field name="date" label={t("date")} error={fieldError("date")}>
          <Input id="date" name="date" type="date" defaultValue={draft.date} required className={aiClass("date")} />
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
          <Input id="vendor" name="vendor" defaultValue={draft.vendor} className={aiClass("vendor")} />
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
            <Field name="fuelState" label={t("fuelState")} error={fieldError("fuelState")}>
              <Input id="fuelState" name="fuelState" maxLength={2} className={cn("uppercase", aiClass("fuelState"))} defaultValue={draft.fuelState} placeholder="TX" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field name="gallons" label={t("gallons")}>
                <NumberInput id="gallons" name="gallons" suffix="gal" defaultValue={draft.gallons} className={aiClass("gallons")} />
              </Field>
              <Field name="pricePerGallon" label={tr("pricePerGallon")}>
                <NumberInput id="pricePerGallon" name="pricePerGallon" prefix="$" step="0.001" defaultValue={draft.pricePerGallon} className={aiClass("pricePerGallon")} />
              </Field>
            </div>
          </>
        )}
      </div>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onDone}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" />}
          {pending ? tc("saving") : type === "EXPENSE" && !tx ? tr("saveExpense") : tc("save")}
        </Button>
      </div>
    </form>
  );
}
