"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, CheckCircle2, Clock, CreditCard, Gauge, Loader2, MapPinned, Paperclip, Sparkles, Wallet, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/format";
import { logOdometer, logStateEntry } from "@/server/actions/driver";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getPosition, uploadDriverFile } from "./client-utils";
import { intlLocale } from "@/i18n/config";

const US_STATES =
  "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");

type Expense = { id: string; status: "PENDING_REVIEW" | "APPROVED" | "REJECTED"; paidBy: "COMPANY_CARD" | "DRIVER"; amount: number | null; vendor: string | null; date: string | null; rejectionReason: string | null; createdAt: string };
type Log = { id: string; type: "ODOMETER_START" | "ODOMETER_END" | "STATE_ENTRY"; odometer: number | null; state: string | null; at: string };

export function ExpensesTab({ truck, expenses, logs, odometerStale = false }: { truck: { unitNumber: string; odometer: number | null } | null; expenses: Expense[]; logs: Log[]; odometerStale?: boolean }) {
  const t = useTranslations("driverApp.expenses");
  const tu = useTranslations("driverApp.upload");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [odometer, setOdometer] = useState("");
  const [state, setState] = useState("");
  const [paidBy, setPaidBy] = useState<"COMPANY_CARD" | "DRIVER">("COMPANY_CARD");
  const [uploading, setUploading] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const when = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        after?.();
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  const sendOdometer = (type: "ODOMETER_START" | "ODOMETER_END") => {
    const value = Number(odometer.replace(/\D/g, ""));
    if (!value) return toast.error(t("odometerRequired"));
    run(
      async () => {
        const pos = await getPosition(5000);
        return logOdometer({ type, odometer: value, lat: pos?.lat ?? null, lon: pos?.lon ?? null });
      },
      t("odometerSaved"),
      () => setOdometer(""),
    );
  };

  const sendState = () => {
    if (!US_STATES.includes(state)) return toast.error(t("stateRequired"));
    run(
      async () => {
        const pos = await getPosition(5000);
        return logStateEntry({ state, odometer: Number(odometer.replace(/\D/g, "")) || null, lat: pos?.lat ?? null, lon: pos?.lon ?? null });
      },
      t("stateSaved", { state }),
    );
  };

  const sendReceipt = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    const res = await uploadDriverFile("receipt", file, { paidBy });
    setUploading(false);
    if (cameraRef.current) cameraRef.current.value = "";
    if (fileRef.current) fileRef.current.value = "";
    if (res.ok) {
      const count = "count" in res ? (res.count ?? 1) : 1;
      toast.success("autoApproved" in res && res.autoApproved ? t("receiptAutoApproved") : count > 1 ? t("receiptsSent", { count }) : t("receiptSent"));
      router.refresh();
    } else toast.error(tu(res.error));
  };

  const statusBadge = (e: Expense) =>
    e.status === "APPROVED" ? (
      <Badge variant="outline" className="gap-1 border-status-good/40 bg-status-good/10 text-status-good-ink">
        <CheckCircle2 className="size-3" /> {t("status.APPROVED")}
      </Badge>
    ) : e.status === "REJECTED" ? (
      <Badge variant="outline" className="gap-1 border-status-critical/40 bg-status-critical/10 text-status-critical">
        <XCircle className="size-3" /> {t("status.REJECTED")}
      </Badge>
    ) : (
      <Badge variant="outline" className="gap-1 border-status-warning/60 bg-status-warning/15">
        <Clock className="size-3" /> {t("status.PENDING_REVIEW")}
      </Badge>
    );

  return (
    <div className="grid gap-3">
      {odometerStale && (
        <a href="#odometer" className="flex items-center gap-3 rounded-2xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm">
          <Gauge className="size-6 shrink-0 text-amber-600" />
          <span className="flex-1">
            <span className="block font-semibold">{t("odometerReminderTitle")}</span>
            <span className="block text-xs text-muted-foreground">{t("odometerReminderBody")}</span>
          </span>
        </a>
      )}
      {/* Recibo: ação principal da aba */}
      <Card className="gap-3 py-4">
        <CardContent className="grid gap-3 px-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("paidBy")}>
            {(["COMPANY_CARD", "DRIVER"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={paidBy === p}
                onClick={() => setPaidBy(p)}
                className={cn(
                  "flex h-14 items-center justify-center gap-2 rounded-xl border-2 px-2 text-sm font-semibold",
                  paidBy === p ? "border-primary bg-primary/10 text-foreground" : "text-muted-foreground",
                )}
              >
                {p === "COMPANY_CARD" ? <CreditCard className="size-5" /> : <Wallet className="size-5" />}
                {t(`paidByOptions.${p}`)}
              </button>
            ))}
          </div>
          <Button type="button" className="h-20 text-lg" disabled={uploading} onClick={() => cameraRef.current?.click()}>
            {uploading ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-7" />}
            {uploading ? t("reading") : t("photoReceipt")}
          </Button>
          <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <Paperclip /> {t("attachPdf")}
          </Button>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" /> {t("aiHint")}
          </p>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => sendReceipt(e.target.files?.[0])} />
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => sendReceipt(e.target.files?.[0])} />
        </CardContent>
      </Card>

      {/* Odômetro e estado (IFTA) */}
      <Card id="odometer" className="scroll-mt-20 gap-3 py-4">
        <CardHeader className="px-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="size-4" /> {t("odometer")}
          </CardTitle>
          {truck?.odometer != null && <p className="text-xs text-muted-foreground">{t("lastOdometer", { value: truck.odometer.toLocaleString("en-US"), unit: truck.unitNumber })}</p>}
        </CardHeader>
        <CardContent className="grid gap-3 px-4">
          <Input
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="412850"
            value={odometer}
            onChange={(e) => setOdometer(e.target.value.replace(/\D/g, "").slice(0, 7))}
            className="h-12 text-center text-xl font-semibold tabular-nums"
            aria-label={t("odometer")}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" className="h-12" disabled={pending || !truck} onClick={() => sendOdometer("ODOMETER_START")}>
              {t("tripStart")}
            </Button>
            <Button type="button" variant="secondary" className="h-12" disabled={pending || !truck} onClick={() => sendOdometer("ODOMETER_END")}>
              {t("tripEnd")}
            </Button>
          </div>
          <div className="grid grid-cols-[96px_1fr] gap-2">
            <select
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="h-12 rounded-lg border bg-background px-2 text-center text-lg font-semibold"
              aria-label={t("state")}
            >
              <option value="">—</option>
              {US_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <Button type="button" className="h-12" disabled={pending} onClick={sendState}>
              {pending ? <Loader2 className="animate-spin" /> : <MapPinned />} {t("logState")}
            </Button>
          </div>
          {logs.length > 0 && (
            <ul className="grid gap-1 text-xs text-muted-foreground">
              {logs.slice(0, 4).map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <span>{l.type === "STATE_ENTRY" ? t("enteredState", { state: l.state ?? "" }) : `${t(l.type === "ODOMETER_START" ? "tripStart" : "tripEnd")} · ${l.odometer?.toLocaleString("en-US")}`}</span>
                  <span>{when(l.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Recibos enviados */}
      <section className="grid gap-2">
        <h2 className="px-1 text-sm font-semibold text-muted-foreground">{t("sent")}</h2>
        {expenses.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">{t("noneSent")}</p>
        ) : (
          expenses.map((e) => (
            <div key={e.id} className="grid gap-1 rounded-xl border bg-card px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{e.vendor ?? t("receipt")}</span>
                <span className="font-semibold tabular-nums">{e.amount !== null ? formatUsd(e.amount) : "—"}</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {when(e.createdAt)} · {t(`paidByOptions.${e.paidBy}`)}
                </span>
                {statusBadge(e)}
              </div>
              {e.status === "REJECTED" && e.rejectionReason && <p className="text-xs text-status-critical">{t("reason", { reason: e.rejectionReason })}</p>}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
