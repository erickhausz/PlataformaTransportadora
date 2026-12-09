"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CircleCheck, Loader2 } from "lucide-react";
import { formatUsd } from "@/lib/format";
import { settleTransactions } from "@/server/actions/transactions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";

const CHANNELS = ["ACH", "CHECK", "CARD", "CASH", "FACTORING", "DIRECT", "OTHER"] as const;

export interface SettleTarget {
  ids: string[];
  /** Soma com sinal (receitas positivas, despesas negativas) para o resumo */
  total: number;
  /** Baixa individual: permite ajustar o valor efetivamente pago/recebido */
  single?: { amount: number; description: string; type: "INCOME" | "EXPENSE"; channel: string | null };
}

export function SettleDialog({ target, onClose }: { target: SettleTarget | null; onClose: () => void }) {
  const t = useTranslations("transactions");
  const tc = useTranslations("common");
  const te = useTranslations("enums.channel");
  const tAll = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(target?.single ? String(target.single.amount) : "");
  const [channel, setChannel] = useState<string>(target?.single?.channel ?? "none");
  const [reference, setReference] = useState("");

  if (!target) return null;
  const isIncome = target.single ? target.single.type === "INCOME" : target.total >= 0;

  const submit = () =>
    startTransition(async () => {
      const res = await settleTransactions({
        ids: target.ids,
        paidAt,
        channel: channel === "none" ? null : (channel as (typeof CHANNELS)[number]),
        reference: reference.trim() || null,
        amount: target.single && Number(amount) > 0 && Number(amount) !== target.single.amount ? Number(amount) : undefined,
      });
      if (res.ok) {
        toast.success(t("settledToast", { count: res.data?.count ?? 0 }));
        onClose();
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CircleCheck className="size-5 text-status-good" />
            {isIncome ? t("settleIncomeTitle") : t("settleExpenseTitle")}
          </DialogTitle>
          <DialogDescription>
            {target.single ? target.single.description : t("settleBulkDescription", { count: target.ids.length, total: formatUsd(target.total) })}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="settle-paidAt" label={isIncome ? t("receivedOn") : t("paidOn")}>
            <Input id="settle-paidAt" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} required />
          </Field>
          {target.single && (
            <Field name="settle-amount" label={isIncome ? t("amountReceived") : t("amountPaid")} hint={t("amountAdjustHint")}>
              <NumberInput id="settle-amount" prefix="$" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          )}
          <Field name="settle-channel" label={t("channel")}>
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger id="settle-channel" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {CHANNELS.map((c) => (
                  <SelectItem key={c} value={c}>
                    {te(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="settle-reference" label={t("reference")} hint={t("referenceHint")}>
            <Input id="settle-reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={submit} disabled={pending || !paidAt}>
            {pending ? <Loader2 className="animate-spin" /> : <CircleCheck />}
            {t("settle")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
