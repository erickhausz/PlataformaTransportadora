"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Calculator, ChevronLeft, ChevronRight, Loader2, Lock, Plus, X } from "lucide-react";
import { formatUsd } from "@/lib/format";
import { closeSettlement, previewSettlement } from "@/server/actions/billing";
import type { SettlementPreview } from "@/server/billing/settlement-calc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field, NumberInput } from "@/components/forms/field";
import { intlLocale } from "@/i18n/config";

type DriverOpt = { id: string; name: string; type: "COMPANY_DRIVER" | "OWNER_OPERATOR"; active: boolean };
type Deduction = { key: number; description: string; amount: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
/** Semana de pagamento segunda a domingo; por padrão a semana passada (a que se acerta hoje). */
function weekOf(ref: Date) {
  const d = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), ref.getUTCDate()));
  const monday = new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
  return { start: iso(monday), end: iso(new Date(monday.getTime() + 6 * 86_400_000)) };
}
const shift = (date: string, days: number) => iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000));

const PRESETS = ["cashAdvance", "insurance", "trailerRental", "fuelCard", "escrow"] as const;

/**
 * Montagem do acerto: motorista + período → ganhos por carga e reembolsos aprovados (calculados
 * no servidor), deduções digitadas aqui e o líquido. Fechar congela, registra o pagamento no
 * caixa e abre o Settlement Statement em PDF.
 */
export function SettlementBuilder({ drivers }: { drivers: DriverOpt[] }) {
  const t = useTranslations("settlements");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [driverId, setDriverId] = useState(drivers.find((d) => d.active)?.id ?? "");
  const [period, setPeriod] = useState(() => weekOf(new Date(Date.now() - 7 * 86_400_000)));
  const [paidAt, setPaidAt] = useState(() => iso(new Date()));
  const [notes, setNotes] = useState("");
  const [preview, setPreview] = useState<SettlementPreview | null>(null);
  const [deductions, setDeductions] = useState<Deduction[]>([]);

  const n = (v: string) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  const dedTotal = deductions.reduce((s, d) => s + n(d.amount), 0);
  const net = preview ? Math.round((preview.earnings + preview.reimbursementTotal - dedTotal) * 100) / 100 : 0;
  const day = (s: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));

  const calculate = (p = period, id = driverId) => {
    if (!id) return;
    start(async () => {
      const res = await previewSettlement({ driverId: id, start: p.start, end: p.end });
      if (res.ok && res.data) setPreview(res.data);
      else toast.error(tAll((res.ok ? "common.error" : res.error) as never));
    });
  };
  const movePeriod = (days: number) => {
    const p = { start: shift(period.start, days), end: shift(period.end, days) };
    setPeriod(p);
    if (preview) calculate(p);
  };

  const close = () =>
    start(async () => {
      if (!preview) return;
      const bad = deductions.some((d) => n(d.amount) > 0 && !d.description.trim());
      if (bad) return void toast.error(t("deductionNeedsDescription"));
      const res = await closeSettlement({
        driverId,
        start: period.start,
        end: period.end,
        paidAt,
        notes: notes || null,
        deductions: deductions.filter((d) => n(d.amount) > 0).map((d) => ({ description: d.description.trim(), amount: n(d.amount) })),
      });
      if (!res.ok) return void toast.error(tAll(res.error as never));
      toast.success(t("closed", { number: res.data?.number ?? "" }));
      window.open(`/api/settlements/${res.data?.id}/pdf?lang=${locale}`, "_blank", "noopener");
      setPreview(null);
      setDeductions([]);
      setNotes("");
      router.refresh();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("newTitle")}</CardTitle>
        <CardDescription>{t("newHint")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
          <Field name="st-driver" label={t("driver")}>
            <Select
              value={driverId}
              onValueChange={(v) => {
                setDriverId(v);
                setPreview(null);
              }}
            >
              <SelectTrigger id="st-driver" className="w-full">
                <SelectValue placeholder={t("pickDriver")} />
              </SelectTrigger>
              <SelectContent>
                {drivers.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} · {tAll(`enums.driverType.${d.type}` as never)}
                    {!d.active && ` (${t("inactive")})`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">{t("period")}</span>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" onClick={() => movePeriod(-7)} aria-label={t("prevWeek")}>
                <ChevronLeft />
              </Button>
              <Input type="date" aria-label={t("from")} value={period.start} onChange={(e) => setPeriod({ ...period, start: e.target.value })} className="w-40" />
              <span className="text-muted-foreground">–</span>
              <Input type="date" aria-label={t("to")} value={period.end} onChange={(e) => setPeriod({ ...period, end: e.target.value })} className="w-40" />
              <Button type="button" variant="outline" size="icon" onClick={() => movePeriod(7)} aria-label={t("nextWeek")}>
                <ChevronRight />
              </Button>
            </div>
          </div>
          <Button onClick={() => calculate()} disabled={!driverId || pending}>
            {pending && !preview ? <Loader2 className="animate-spin" /> : <Calculator />} {t("calculate")}
          </Button>
        </div>

        {preview && (
          <>
            <section className="grid gap-2">
              <h3 className="flex items-center justify-between text-sm font-semibold">
                {t("earnings")} <span className="text-xs font-normal text-muted-foreground">{preview.driver.payBasis}</span>
              </h3>
              {preview.loads.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{t("noLoads")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("date")}</TableHead>
                      <TableHead>{t("load")}</TableHead>
                      <TableHead>{t("basis")}</TableHead>
                      <TableHead className="text-right">{t("amount")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.loads.map((l) => (
                      <TableRow key={l.routeId}>
                        <TableCell>{day(l.date)}</TableCell>
                        <TableCell>
                          {l.loadNumber && <span className="font-medium">#{l.loadNumber} · </span>}
                          {l.lane}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{l.basis}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatUsd(l.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section className="grid gap-2">
              <h3 className="text-sm font-semibold">{t("reimbursements")}</h3>
              {preview.reimbursements.length === 0 ? (
                <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{t("noReimbursements")}</p>
              ) : (
                <Table>
                  <TableBody>
                    {preview.reimbursements.map((r) => (
                      <TableRow key={r.expenseId}>
                        <TableCell className="w-24">{day(r.date)}</TableCell>
                        <TableCell>{[r.vendor, r.description].filter(Boolean).join(" · ")}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatUsd(r.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section className="grid gap-2">
              <h3 className="text-sm font-semibold">{t("deductions")}</h3>
              {deductions.map((d) => (
                <div key={d.key} className="grid grid-cols-[minmax(0,1fr)_160px_auto] gap-2">
                  <Input
                    aria-label={t("description")}
                    value={d.description}
                    onChange={(e) => setDeductions((list) => list.map((x) => (x.key === d.key ? { ...x, description: e.target.value } : x)))}
                  />
                  <NumberInput aria-label={t("amount")} prefix="$" value={d.amount} onChange={(e) => setDeductions((list) => list.map((x) => (x.key === d.key ? { ...x, amount: e.target.value } : x)))} />
                  <Button type="button" variant="ghost" size="icon" onClick={() => setDeductions((list) => list.filter((x) => x.key !== d.key))} aria-label={tAll("common.delete")}>
                    <X />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => (
                  <Button key={p} type="button" variant="outline" size="sm" onClick={() => setDeductions((list) => [...list, { key: Date.now(), description: t(`presets.${p}`), amount: "" }])}>
                    <Plus /> {t(`presets.${p}`)}
                  </Button>
                ))}
                <Button type="button" variant="ghost" size="sm" onClick={() => setDeductions((list) => [...list, { key: Date.now(), description: "", amount: "" }])}>
                  <Plus /> {t("other")}
                </Button>
              </div>
            </section>

            <div className="grid gap-4 rounded-xl border bg-muted/30 p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                <dt className="text-muted-foreground">{t("earnings")}</dt>
                <dd className="text-right tabular-nums sm:text-left">{formatUsd(preview.earnings)}</dd>
                <dt className="text-muted-foreground">{t("reimbursements")}</dt>
                <dd className="text-right tabular-nums sm:text-left">+{formatUsd(preview.reimbursementTotal)}</dd>
                <dt className="text-muted-foreground">{t("deductions")}</dt>
                <dd className="text-right tabular-nums sm:text-left">-{formatUsd(dedTotal)}</dd>
                <dt className="font-semibold">{t("netPay")}</dt>
                <dd className={`text-right text-lg font-bold tabular-nums sm:text-left ${net < 0 ? "text-status-critical" : ""}`}>{formatUsd(net)}</dd>
              </dl>
              <div className="grid gap-2 sm:w-64">
                <Field name="st-paidAt" label={t("paidAt")}>
                  <Input id="st-paidAt" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
                </Field>
                <Input aria-label={tAll("common.notes")} placeholder={tAll("common.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
                <Button onClick={close} disabled={pending || net < 0 || (preview.loads.length === 0 && preview.reimbursements.length === 0)}>
                  {pending ? <Loader2 className="animate-spin" /> : <Lock />} {t("close")}
                </Button>
                <p className="text-xs text-muted-foreground">{t("closeHint", { start: day(period.start), end: day(period.end) })}</p>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
