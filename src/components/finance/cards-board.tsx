"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { CalendarClock, ChevronDown, CircleCheck, CreditCard, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { formatDateShort, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CardView, StatementState, StatementView } from "@/server/queries/cards";
import { deleteCard, payStatement, saveCard } from "@/server/actions/cards";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Field, NumberInput } from "@/components/forms/field";
import { useFormAction } from "@/components/forms/use-form-action";

const DAY = 86_400_000;
const daysUntil = (iso: string, today: string) => Math.round((Date.parse(iso) - Date.parse(today)) / DAY);

const STATE_STYLE: Record<StatementState, string> = {
  OPEN: "border-primary/40 bg-primary/10 text-primary",
  CLOSED: "border-status-warning/60 bg-status-warning/15 text-foreground",
  OVERDUE: "border-status-critical/40 bg-status-critical/10 text-status-critical",
  PAID: "border-status-good/40 bg-status-good/10 text-status-good-ink",
  FUTURE: "text-muted-foreground",
};

function StateBadge({ state }: { state: StatementState }) {
  const t = useTranslations("cards.state");
  return (
    <Badge variant="outline" className={STATE_STYLE[state]}>
      {t(state)}
    </Badge>
  );
}

// ─── Formulário de cartão ───────────────────────────────────────

function CardDialog({ card, onClose }: { card?: CardView; onClose: () => void }) {
  const t = useTranslations("cards");
  const tc = useTranslations("common");
  const [active, setActive] = useState(card?.active ?? true);
  const { formAction, pending, fieldError } = useFormAction(saveCard, { onSuccess: onClose });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{card ? t("editCard") : t("newCard")}</DialogTitle>
          <DialogDescription>{t("cardHint")}</DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4">
          {card && <input type="hidden" name="id" value={card.id} />}
          <input type="hidden" name="active" value={active ? "on" : "off"} />
          <div className="grid gap-4 sm:grid-cols-[1fr_110px]">
            <Field name="name" label={t("name")} error={fieldError("name")}>
              <Input id="name" name="name" defaultValue={card?.name} required placeholder="Chase Ink Business" />
            </Field>
            <Field name="last4" label={t("last4")} error={fieldError("last4")}>
              <Input id="last4" name="last4" defaultValue={card?.last4 ?? ""} maxLength={4} inputMode="numeric" placeholder="4821" />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field name="closingDay" label={t("closingDay")} error={fieldError("closingDay")}>
              <NumberInput id="closingDay" name="closingDay" step="1" min={1} max={31} defaultValue={card?.closingDay ?? 25} required />
            </Field>
            <Field name="dueDay" label={t("dueDay")} error={fieldError("dueDay")}>
              <NumberInput id="dueDay" name="dueDay" step="1" min={1} max={31} defaultValue={card?.dueDay ?? 20} required />
            </Field>
            <Field name="creditLimit" label={t("limit")}>
              <NumberInput id="creditLimit" name="creditLimit" prefix="$" defaultValue={card?.creditLimit ?? ""} />
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">{t("cycleExplain")}</p>
          <div className="flex items-center gap-3">
            <Switch id="card-active" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="card-active" className="font-normal">
              {t("active")}
            </Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {tc("cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {tc("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Pagamento de fatura ────────────────────────────────────────

function PayDialog({ card, statement, onClose }: { card: CardView; statement: StatementView; onClose: () => void }) {
  const t = useTranslations("cards");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [pending, start] = useTransition();
  const submit = () =>
    start(async () => {
      const res = await payStatement(card.id, statement.dueDate, paidAt);
      if (res.ok) {
        toast.success(t("paidToast", { count: res.data?.count ?? 0 }));
        onClose();
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t("payStatement")}</DialogTitle>
          <DialogDescription>
            {card.name} · {t("dueOn", { date: formatDateShort(statement.dueDate, locale) })}
          </DialogDescription>
        </DialogHeader>
        <p className="text-3xl font-semibold tabular-nums">{formatUsd(statement.open)}</p>
        <Field name="pay-date" label={t("paidOn")}>
          <Input id="pay-date" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {tc("cancel")}
          </Button>
          <Button onClick={submit} disabled={pending || !paidAt}>
            {pending ? <Loader2 className="animate-spin" /> : <CircleCheck />}
            {t("confirmPay")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Fatura ─────────────────────────────────────────────────────

function StatementRow({ s, today, onPay }: { s: StatementView; today: string; onPay: () => void }) {
  const t = useTranslations("cards");
  const te = useTranslations("enums.category");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const left = daysUntil(s.dueDate, today);
  return (
    <div className="rounded-lg border">
      <div className="flex flex-wrap items-center justify-between gap-3 p-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 items-center gap-3 text-left">
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
          <span className="grid">
            <span className="flex flex-wrap items-center gap-2 font-medium">
              {t("dueOn", { date: formatDateShort(s.dueDate, locale) })}
              <StateBadge state={s.state} />
            </span>
            <span className="text-xs text-muted-foreground">
              {t("cycle", { from: formatDateShort(s.cycleStart, locale), to: formatDateShort(s.closingDate, locale) })} ·{" "}
              {t("purchases", { count: s.count })}
              {s.state !== "PAID" && ` · ${left >= 0 ? t("inDays", { days: left }) : t("lateDays", { days: -left })}`}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-3">
          <span className="text-right">
            <span className="block font-semibold tabular-nums">{formatUsd(s.state === "PAID" ? s.total : s.open)}</span>
            {s.open > 0 && s.open !== s.total && <span className="block text-xs text-muted-foreground">{t("ofTotal", { total: formatUsd(s.total) })}</span>}
          </span>
          {s.open > 0 && s.state !== "OPEN" && s.state !== "FUTURE" && (
            <Button size="sm" variant={s.state === "OVERDUE" ? "default" : "outline"} onClick={onPay}>
              <CircleCheck /> {t("pay")}
            </Button>
          )}
        </div>
      </div>
      {open && (
        <div className="border-t px-3 pb-3">
          <ul className="divide-y text-sm">
            {s.items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block truncate">{i.description}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateShort(i.date, locale)} · {te(i.category)}
                    {i.truckUnit && ` · ${i.truckUnit}`}
                  </span>
                </span>
                <span className={cn("shrink-0 tabular-nums", i.paid && "text-muted-foreground")}>{formatUsd(i.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ─── Quadro principal ───────────────────────────────────────────

export function CardsBoard({ cards, canWrite, today }: { cards: CardView[]; canWrite: boolean; today: string }) {
  const t = useTranslations("cards");
  const te = useTranslations("enums.category");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [editing, setEditing] = useState<CardView | "new" | null>(null);
  const [paying, setPaying] = useState<{ card: CardView; s: StatementView } | null>(null);
  const [, start] = useTransition();

  // Próximos vencimentos de todos os cartões (inclui a fatura atual, ainda aberta)
  const dues = cards
    .flatMap((c) => [c.current, ...c.upcoming].filter((s): s is StatementView => !!s && s.open > 0).map((s) => ({ card: c, s })))
    .sort((a, b) => a.s.dueDate.localeCompare(b.s.dueDate));
  const next = dues[0];
  const within30 = dues.filter((d) => daysUntil(d.s.dueDate, today) <= 30).reduce((sum, d) => sum + d.s.open, 0);
  const overdue = dues.filter((d) => d.s.dueDate < today).reduce((sum, d) => sum + d.s.open, 0);
  const totalUsed = cards.reduce((s, c) => s + c.used, 0);

  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gap-1 py-4 lg:col-span-2">
          <CardContent className="grid gap-1 px-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <CalendarClock className="size-3.5" /> {t("nextDue")}
            </p>
            {next ? (
              <>
                <p className="text-2xl font-semibold tabular-nums">{formatUsd(next.s.open)}</p>
                <p className="text-xs text-muted-foreground">
                  {next.card.name} · {t("dueOn", { date: formatDateShort(next.s.dueDate, locale) })} ·{" "}
                  {daysUntil(next.s.dueDate, today) >= 0
                    ? t("inDays", { days: daysUntil(next.s.dueDate, today) })
                    : t("lateDays", { days: -daysUntil(next.s.dueDate, today) })}
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t("nothingDue")}</p>
            )}
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="grid gap-1 px-4">
            <p className="text-xs text-muted-foreground">{t("due30")}</p>
            <p className="text-2xl font-semibold tabular-nums">{formatUsd(within30)}</p>
            {overdue > 0 && <p className="text-xs font-medium text-status-critical">{t("overdueAmount", { amount: formatUsd(overdue) })}</p>}
          </CardContent>
        </Card>
        <Card className="gap-1 py-4">
          <CardContent className="grid gap-1 px-4">
            <p className="text-xs text-muted-foreground">{t("totalUsed")}</p>
            <p className="text-2xl font-semibold tabular-nums">{formatUsd(totalUsed)}</p>
            <p className="text-xs text-muted-foreground">{t("totalUsedHint")}</p>
          </CardContent>
        </Card>
      </div>

      {canWrite && (
        <div className="mb-3 flex justify-end">
          <Button onClick={() => setEditing("new")}>
            <Plus /> {t("newCard")}
          </Button>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed py-14 text-center">
          <CreditCard className="size-8 text-muted-foreground" />
          <p className="max-w-sm text-sm text-muted-foreground">{t("empty")}</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {cards.map((card) => {
            const pctUsed = card.creditLimit ? Math.min(100, Math.round((card.used / card.creditLimit) * 100)) : null;
            const cur = card.current;
            return (
              <Card key={card.id} className={cn(!card.active && "opacity-60")}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CreditCard className="size-4 text-muted-foreground" />
                    {card.name}
                    {card.last4 && <span className="font-normal text-muted-foreground">•• {card.last4}</span>}
                  </CardTitle>
                  <CardDescription>{t("cycleShort", { closing: card.closingDay, due: card.dueDay })}</CardDescription>
                  {canWrite && (
                    <CardAction className="flex gap-1">
                      <Button size="icon-sm" variant="ghost" onClick={() => setEditing(card)} aria-label={tc("edit")}>
                        <Pencil />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={tc("delete")}
                        onClick={() => {
                          if (!confirm(t("deleteConfirm"))) return;
                          start(async () => {
                            const res = await deleteCard(card.id);
                            if (res.ok) {
                              toast.success(tc("deleted"));
                              router.refresh();
                            } else toast.error(tAll(res.error as never));
                          });
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </CardAction>
                  )}
                </CardHeader>
                <CardContent className="grid gap-5">
                  {pctUsed !== null && (
                    <div className="grid gap-1.5">
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{t("limitUsed", { used: formatUsd(card.used), limit: formatUsd(card.creditLimit) })}</span>
                        <span className="tabular-nums">{pctUsed}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={cn("h-full rounded-full", pctUsed >= 90 ? "bg-status-critical" : pctUsed >= 70 ? "bg-status-warning" : "bg-primary")}
                          style={{ width: `${pctUsed}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {cur && (
                    <div className="grid gap-3 rounded-xl bg-muted/50 p-4 sm:grid-cols-[1fr_1.2fr]">
                      <div className="grid content-start gap-1">
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                          {t("currentStatement")} <StateBadge state="OPEN" />
                        </p>
                        <p className="text-3xl font-semibold tabular-nums">{formatUsd(cur.open)}</p>
                        <p className="text-xs text-muted-foreground">
                          {t("cycle", { from: formatDateShort(cur.cycleStart, locale), to: formatDateShort(cur.closingDate, locale) })}
                        </p>
                        <p className="text-sm font-medium">
                          {t("dueOn", { date: formatDateShort(cur.dueDate, locale) })} · {t("inDays", { days: daysUntil(cur.dueDate, today) })}
                        </p>
                      </div>
                      <ul className="grid content-start gap-1.5 text-sm">
                        {cur.byCategory.length === 0 ? (
                          <li className="text-muted-foreground">{t("noPurchases")}</li>
                        ) : (
                          cur.byCategory.slice(0, 5).map((c) => (
                            <li key={c.category} className="grid gap-1">
                              <span className="flex justify-between gap-2">
                                <span className="truncate">{te(c.category)}</span>
                                <span className="tabular-nums">{formatUsd(c.amount)}</span>
                              </span>
                              <span className="h-1 overflow-hidden rounded-full bg-background">
                                <span className="block h-full rounded-full bg-primary/70" style={{ width: `${cur.total > 0 ? (c.amount / cur.total) * 100 : 0}%` }} />
                              </span>
                            </li>
                          ))
                        )}
                      </ul>
                    </div>
                  )}

                  {card.upcoming.length > 0 && (
                    <div className="grid gap-2">
                      <p className="text-sm font-medium">{t("toPay")}</p>
                      {card.upcoming.map((s) => (
                        <StatementRow key={s.dueDate} s={s} today={today} onPay={() => setPaying({ card, s })} />
                      ))}
                    </div>
                  )}

                  {card.history.length > 0 && (
                    <details className="group">
                      <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
                        {t("history", { count: card.history.length })}
                      </summary>
                      <div className="mt-2 grid gap-2">
                        {card.history.map((s) => (
                          <StatementRow key={s.dueDate} s={s} today={today} onPay={() => undefined} />
                        ))}
                      </div>
                    </details>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <CardDialog card={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
      {paying && <PayDialog card={paying.card} statement={paying.s} onClose={() => setPaying(null)} />}
    </>
  );
}
