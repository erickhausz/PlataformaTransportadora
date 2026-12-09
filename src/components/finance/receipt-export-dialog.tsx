"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Field } from "@/components/forms/field";

/** Trimestres do ano corrente e anterior: atalhos para o fechamento do IFTA. */
function quarters() {
  const y = new Date().getUTCFullYear();
  return [y, y - 1].flatMap((year) =>
    [4, 3, 2, 1].map((q) => {
      const from = `${year}-${String((q - 1) * 3 + 1).padStart(2, "0")}-01`;
      const end = new Date(Date.UTC(year, q * 3, 0));
      return { label: `Q${q} ${year}`, from, to: end.toISOString().slice(0, 10) };
    }),
  );
}

/** Exporta o pacote de despesas (resumo IFTA por estado + detalhe com links dos comprovantes). */
export function ReceiptExportDialog({ from: initialFrom, to: initialTo, onClose }: { from: string; to: string; onClose: () => void }) {
  const t = useTranslations("receipts");
  const tc = useTranslations("common");
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [state, setState] = useState("");
  const [receiptsOnly, setReceiptsOnly] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  const href = `/api/export/receipts?${new URLSearchParams({
    from,
    to,
    ...(state.trim().length === 2 ? { state: state.trim().toUpperCase() } : {}),
    ...(receiptsOnly ? { receiptsOnly: "1" } : {}),
  }).toString()}`;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("exportTitle")}</DialogTitle>
          <DialogDescription>{t("exportHint")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="flex flex-wrap gap-1.5">
            {quarters()
              .filter((q) => q.from <= today)
              .slice(0, 5)
              .map((q) => (
                <Button
                  key={q.label}
                  type="button"
                  size="sm"
                  variant={from === q.from && to === q.to ? "default" : "outline"}
                  onClick={() => {
                    setFrom(q.from);
                    setTo(q.to);
                  }}
                >
                  {q.label}
                </Button>
              ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="exp-from" label={t("from")}>
              <Input id="exp-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field name="exp-to" label={t("to")}>
              <Input id="exp-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
            <Field name="exp-state" label={t("state")} hint={t("stateHint")}>
              <Input id="exp-state" value={state} maxLength={2} placeholder="TX" className="uppercase" onChange={(e) => setState(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="exp-receipts" checked={receiptsOnly} onCheckedChange={setReceiptsOnly} />
            <Label htmlFor="exp-receipts" className="font-normal">
              {t("receiptsOnly")}
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button asChild disabled={!from || !to || from > to}>
            <a href={href} onClick={() => setTimeout(onClose, 300)}>
              <FileDown /> {t("downloadCsv")}
            </a>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
