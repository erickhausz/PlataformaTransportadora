"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CheckCircle2, CreditCard, Inbox, Loader2, RotateCw, Sparkles, Wallet, XCircle, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/format";
import { EXPENSE_CATEGORIES } from "@/lib/finance/categories";
import { approveExpense, rejectExpense } from "@/server/actions/driver-admin";
import type { MaintenanceLinks, ReviewExpense } from "@/server/queries/reconciliation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, NumberInput } from "@/components/forms/field";
import { fetchReceiptUrl } from "@/components/finance/receipt-viewer";
import { intlLocale } from "@/i18n/config";

type Recent = { id: string; status: string; driverName: string; amount: number | null; vendor: string | null; rejectionReason: string | null; reviewedAt: string; autoApproved: boolean };
type Opt = { id: string; label: string };
const NONE = "none";

/** Comprovante com zoom e rotação (fotos de recibo chegam tortas e pequenas). */
function ReceiptPane({ expense }: { expense: ReviewExpense }) {
  const t = useTranslations("reconciliation");
  const [url, setUrl] = useState<{ id: string; url: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const isPdf = expense.receiptMime === "application/pdf";

  useEffect(() => {
    let alive = true;
    fetchReceiptUrl({ mime: expense.receiptMime, name: expense.receiptName, doc: { type: "expense", id: expense.id } })
      .then((u) => alive && setUrl({ id: expense.id, url: u }))
      .catch(() => alive && setFailed(expense.id));
    return () => {
      alive = false;
    };
  }, [expense]);

  const current = url?.id === expense.id ? url.url : null;
  return (
    <Card className="relative gap-0 overflow-hidden py-0">
      {/* Controles flutuantes sobre o documento */}
      {!isPdf && (
        <div className="absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-popover/95 px-2 py-1 shadow-lg backdrop-blur">
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label={t("zoomOut")}>
            <ZoomOut />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
          <Button size="icon-sm" variant="ghost" onClick={() => setZoom((z) => Math.min(4, z + 0.25))} aria-label={t("zoomIn")}>
            <ZoomIn />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => setRotation((r) => (r + 90) % 360)} aria-label={t("rotate")}>
            <RotateCw />
          </Button>
        </div>
      )}
      <div className="flex h-[70svh] items-center justify-center overflow-auto bg-muted/40 p-4">
        {failed === expense.id ? (
          <p className="text-sm text-muted-foreground">{t("receiptError")}</p>
        ) : !current ? (
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        ) : isPdf ? (
          <iframe src={current} title={expense.receiptName} className="h-full w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária do Storage
          <img
            src={current}
            alt={expense.receiptName}
            style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            className="max-h-full max-w-full origin-center object-contain transition-transform"
          />
        )}
      </div>
    </Card>
  );
}

function ReviewForm({ expense, trucks, links, canWrite, onDone }: { expense: ReviewExpense; trucks: Opt[]; links: MaintenanceLinks; canWrite: boolean; onDone: () => void }) {
  const t = useTranslations("reconciliation");
  const te = useTranslations("enums.category");
  const tAll = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({
    amount: expense.amount ? String(expense.amount) : "",
    date: expense.date ?? expense.createdAt.slice(0, 10),
    vendor: expense.vendor ?? "",
    description: expense.summary ?? expense.vendor ?? "",
    category: (expense.category ?? "FUEL") as string,
    // O final do cartão lido no recibo vale mais que a escolha do motorista no app
    paidBy: expense.suggestedPaidBy ?? expense.paidBy,
    truckId: expense.truckId ?? NONE,
    state: expense.state ?? "",
    gallons: expense.gallons ? String(expense.gallons) : "",
    pricePerGallon: expense.pricePerGallon ? String(expense.pricePerGallon) : "",
    odometer: expense.scannedOdometer ? String(expense.scannedOdometer) : "",
    scheduleId: NONE,
    inspectionId: NONE,
  });
  const [reason, setReason] = useState("");
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const fuel = f.category === "FUEL";
  const maintenance = f.category === "REPAIRS_MAINTENANCE" || f.category === "TIRES";
  const truckPlans = links.plans.filter((p) => p.truckId === f.truckId);
  const truckDefects = links.defects.filter((d) => d.truckId === f.truckId);

  const finish = (res: { ok: boolean; error?: string }, msg: string) => {
    if (res.ok) {
      toast.success(msg);
      onDone();
      router.refresh();
    } else toast.error(tAll(res.error as never));
  };

  const approve = () =>
    start(async () => {
      const num = (v: string) => (v.trim() ? Number(v) : null);
      finish(
        await approveExpense(expense.id, {
          amount: Number(f.amount),
          date: f.date,
          vendor: f.vendor.trim() || null,
          description: f.description.trim() || f.vendor.trim() || te(f.category as never),
          category: f.category as (typeof EXPENSE_CATEGORIES)[number],
          paidBy: f.paidBy,
          truckId: f.truckId === NONE ? null : f.truckId,
          state: fuel && /^[A-Za-z]{2}$/.test(f.state) ? f.state.toUpperCase() : null,
          gallons: fuel ? num(f.gallons) : null,
          pricePerGallon: fuel ? num(f.pricePerGallon) : null,
          odometer: f.odometer ? Math.round(Number(f.odometer)) : null,
          scheduleId: maintenance && f.scheduleId !== NONE ? f.scheduleId : null,
          inspectionId: maintenance && f.inspectionId !== NONE ? f.inspectionId : null,
        }),
        t(f.paidBy === "DRIVER" ? "approvedReimburse" : "approved"),
      );
    });

  return (
    <Card
      className="gap-3 py-4 lg:sticky lg:top-20"
      onKeyDown={(e) => {
        // ⌘/Ctrl + Enter aprova sem tirar a mão do teclado
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canWrite && !pending && Number(f.amount) > 0 && f.date) {
          e.preventDefault();
          approve();
        }
      }}
    >
      <CardContent className="grid gap-3 px-4">
        <p className="kpi-label flex items-center gap-1.5">
          <Sparkles className="size-3.5 text-primary" /> {t("validateTitle")}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">{expense.driverName}</span>
          {expense.truckUnit && <Badge variant="outline">{expense.truckUnit}</Badge>}
          {expense.loadNumber && <Badge variant="outline">#{expense.loadNumber}</Badge>}
          {expense.confidence !== null && (
            <Badge variant="secondary" className={cn("gap-1", expense.confidence < 0.6 && "bg-status-warning/20")}>
              <Sparkles className="size-3" /> {t("aiConfidence", { pct: Math.round(expense.confidence * 100) })}
            </Badge>
          )}
        </div>
        {expense.note && <p className="rounded-md bg-muted px-3 py-2 text-sm">“{expense.note}”</p>}
        <ReceiptHints expense={expense} fuel={fuel} gallons={f.gallons} />
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("paidBy")}>
          {(["COMPANY_CARD", "DRIVER"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={f.paidBy === p}
              onClick={() => set("paidBy")(p)}
              className={cn("flex h-10 items-center justify-center gap-2 rounded-lg border-2 text-sm font-medium", f.paidBy === p ? "border-primary bg-primary/10" : "text-muted-foreground")}
            >
              {p === "COMPANY_CARD" ? <CreditCard className="size-4" /> : <Wallet className="size-4" />}
              {tAll(`driverApp.expenses.paidByOptions.${p}`)}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field name="rc-amount" label={t("amount")}>
            <NumberInput id="rc-amount" prefix="$" value={f.amount} onChange={(e) => set("amount")(e.target.value)} />
          </Field>
          <Field name="rc-date" label={t("date")}>
            <Input id="rc-date" type="date" value={f.date} onChange={(e) => set("date")(e.target.value)} />
          </Field>
          <Field name="rc-vendor" label={t("vendor")}>
            <Input id="rc-vendor" value={f.vendor} onChange={(e) => set("vendor")(e.target.value)} />
          </Field>
          <Field name="rc-category" label={t("category")}>
            <Select value={f.category} onValueChange={set("category")}>
              <SelectTrigger id="rc-category" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPENSE_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {te(c)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="rc-desc" label={t("description")} className="sm:col-span-2">
            <Input id="rc-desc" value={f.description} onChange={(e) => set("description")(e.target.value)} />
          </Field>
          <Field name="rc-truck" label={t("truck")}>
            <Select value={f.truckId} onValueChange={(v) => setF((x) => ({ ...x, truckId: v, scheduleId: NONE, inspectionId: NONE }))}>
              <SelectTrigger id="rc-truck" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>—</SelectItem>
                {trucks.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {(fuel || maintenance) && (
            <Field name="rc-odometer" label={t("odometerField")} hint={expense.scannedOdometer ? t("odometerRead") : undefined}>
              <NumberInput id="rc-odometer" step="1" suffix="mi" value={f.odometer} onChange={(e) => set("odometer")(e.target.value)} />
            </Field>
          )}
          {maintenance && f.truckId !== NONE && (
            <div className="grid gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 sm:col-span-2">
              <p className="kpi-label text-[10px]">{t("maintenanceLink")}</p>
              <Field name="rc-plan" label={t("planDone")}>
                <Select value={f.scheduleId} onValueChange={set("scheduleId")}>
                  <SelectTrigger id="rc-plan" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("noPlan")}</SelectItem>
                    {truckPlans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {truckDefects.length > 0 && (
                <Field name="rc-defect" label={t("defectFixed")}>
                  <Select value={f.inspectionId} onValueChange={set("inspectionId")}>
                    <SelectTrigger id="rc-defect" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("noDefect")}</SelectItem>
                      {truckDefects.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <p className="text-xs text-muted-foreground">{t("maintenanceLinkHint")}</p>
            </div>
          )}
          {fuel && (
            <>
              <Field name="rc-state" label={t("state")}>
                <Input id="rc-state" maxLength={2} className="uppercase" value={f.state} onChange={(e) => set("state")(e.target.value)} placeholder="TX" />
              </Field>
              <Field name="rc-gallons" label={t("gallons")}>
                <NumberInput id="rc-gallons" suffix="gal" value={f.gallons} onChange={(e) => set("gallons")(e.target.value)} />
              </Field>
              <Field name="rc-ppg" label={t("pricePerGallon")}>
                <NumberInput id="rc-ppg" prefix="$" step="0.001" value={f.pricePerGallon} onChange={(e) => set("pricePerGallon")(e.target.value)} />
              </Field>
            </>
          )}
        </div>
        {canWrite ? (
          <>
            <Button className="h-11 bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600" disabled={pending || !(Number(f.amount) > 0) || !f.date} onClick={approve}>
              {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {t("approve")}
              <kbd className="ml-auto hidden rounded border border-white/30 px-1.5 text-[10px] font-medium sm:inline">⌘↵</kbd>
            </Button>
            <div className="flex gap-2">
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("reasonPlaceholder")} />
              <Button variant="outline" className="text-status-critical" disabled={pending || reason.trim().length < 3} onClick={() => start(async () => finish(await rejectExpense(expense.id, reason), t("rejected")))}>
                <XCircle /> {t("reject")}
              </Button>
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">{t("readOnly")}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function ExpenseReview({ pending, recent, trucks, links, canWrite }: { pending: ReviewExpense[]; recent: Recent[]; trucks: Opt[]; links: MaintenanceLinks; canWrite: boolean }) {
  const t = useTranslations("reconciliation");
  const locale = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(pending[0]?.id ?? null);
  const selected = pending.find((e) => e.id === selectedId) ?? pending[0] ?? null;
  const when = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  // Atalhos da caixa de entrada: j/↓ próximo, k/↑ anterior (fora de campos de texto)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      const idx = pending.findIndex((x) => x.id === (selectedId ?? pending[0]?.id));
      if (e.key === "j" || e.key === "ArrowDown") setSelectedId(pending[Math.min(pending.length - 1, idx + 1)]?.id ?? null);
      else if (e.key === "k" || e.key === "ArrowUp") setSelectedId(pending[Math.max(0, idx - 1)]?.id ?? null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, selectedId]);

  if (!selected) {
    return (
      <div className="grid gap-4">
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed py-12 text-center">
          <Inbox className="size-8 text-muted-foreground" />
          <p className="font-medium">{t("allClear")}</p>
          <p className="text-sm text-muted-foreground">{t("allClearHint")}</p>
        </div>
        <RecentList recent={recent} when={when} />
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)_380px] lg:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        {/* Caixa de entrada: recibos pendentes (j/k ou ↑/↓ navegam) */}
        <aside className="flex gap-2 overflow-x-auto pb-1 lg:col-span-2 xl:col-span-1 xl:sticky xl:top-20 xl:max-h-[calc(100svh-7rem)] xl:flex-col xl:overflow-y-auto xl:pb-0">
          <p className="kpi-label hidden px-1 xl:block">{t("inbox", { count: pending.length })}</p>
          {pending.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setSelectedId(e.id)}
              aria-current={e.id === selected.id ? "true" : undefined}
              className={cn(
                "grid min-w-44 shrink-0 gap-0.5 rounded-lg border px-3 py-2 text-left text-sm transition-colors",
                e.id === selected.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "bg-card hover:bg-muted/60",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="truncate font-medium">{e.vendor ?? t("unknownVendor")}</span>
                <span className="font-semibold tabular-nums">{e.amount !== null ? formatUsd(e.amount) : "—"}</span>
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {e.driverName} · {when(e.createdAt)}
              </span>
            </button>
          ))}
        </aside>
        <ReceiptPane expense={selected} />
        <ReviewForm
          key={selected.id}
          expense={selected}
          trucks={trucks}
          links={links}
          canWrite={canWrite}
          onDone={() => setSelectedId(pending.find((e) => e.id !== selected.id)?.id ?? null)}
        />
      </div>
      <RecentList recent={recent} when={when} />
    </div>
  );
}

function RecentList({ recent, when }: { recent: Recent[]; when: (iso: string) => string }) {
  const t = useTranslations("reconciliation");
  if (recent.length === 0) return null;
  return (
    <section className="grid gap-1.5">
      <h2 className="text-sm font-semibold text-muted-foreground">{t("recent")}</h2>
      {recent.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
          {r.status === "APPROVED" ? <CheckCircle2 className="size-4 text-status-good" /> : <XCircle className="size-4 text-status-critical" />}
          <span className="font-medium">{r.vendor ?? t("unknownVendor")}</span>
          <span className="text-muted-foreground">· {r.driverName}</span>
          {r.autoApproved && (
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">{t("autoApproved")}</span>
          )}
          {r.rejectionReason && <span className="text-xs text-status-critical">“{r.rejectionReason}”</span>}
          <span className="ml-auto tabular-nums">{r.amount !== null ? formatUsd(r.amount) : "—"}</span>
          <span className="text-xs text-muted-foreground">{when(r.reviewedAt)}</span>
        </div>
      ))}
    </section>
  );
}

/** Pistas lidas do recibo: cartão da empresa ou pessoal, combustível sem galões e possível duplicidade. */
function ReceiptHints({ expense, fuel, gallons }: { expense: ReviewExpense; fuel: boolean; gallons: string }) {
  const t = useTranslations("reconciliation.hints");
  const tPaid = useTranslations("driverApp.expenses.paidByOptions");
  const items: { tone: "good" | "warn" | "bad"; text: string }[] = [];

  if (expense.cardLast4) {
    const type = expense.paymentType ? t(`payment.${expense.paymentType}` as never) : "";
    items.push(
      expense.companyCard
        ? { tone: "good", text: t("companyCard", { last4: expense.cardLast4, type, card: expense.companyCard }) }
        : { tone: "warn", text: t("personalCard", { last4: expense.cardLast4, type }) },
    );
    if (expense.suggestedPaidBy && expense.suggestedPaidBy !== expense.paidBy) {
      items.push({ tone: "warn", text: t("driverChose", { choice: tPaid(expense.paidBy) }) });
    }
  } else if (expense.paymentType === "CASH") {
    items.push({ tone: "warn", text: t("cash") });
  }
  if (fuel && !Number(gallons)) items.push({ tone: "warn", text: t("noGallons") });
  if (fuel && expense.fuelType === "GASOLINE") items.push({ tone: "warn", text: t("gasoline") });
  if (expense.duplicateOf) items.push({ tone: "bad", text: t("duplicate", { match: expense.duplicateOf }) });
  if (expense.photoPart) items.unshift({ tone: "warn", text: t("photoPart", { n: expense.photoPart.n, total: expense.photoPart.total, amount: expense.amount !== null ? formatUsd(expense.amount) : "—" }) });
  if (items.length === 0) return null;

  const TONE = {
    good: "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    warn: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-300",
    bad: "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-300",
  };
  return (
    <ul className="grid gap-1.5">
      {items.map((i, n) => (
        <li key={n} className={cn("rounded-md border px-3 py-1.5 text-xs", TONE[i.tone])}>
          {i.text}
        </li>
      ))}
    </ul>
  );
}
