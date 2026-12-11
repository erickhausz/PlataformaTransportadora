"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertTriangle, ArrowRight, Calculator, CheckCircle2, Circle, Clock, Loader2, MapPin, Receipt, Search, ShieldAlert, Truck, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatRate, formatUsd } from "@/lib/format";
import { LEVEL_STYLE, type ComplianceLevel } from "@/lib/compliance";
import { updateRouteStatus } from "@/server/actions/routes";
import { generateInvoice } from "@/server/actions/billing";
import { setTruckOutOfService } from "@/server/actions/compliance";
import type { DispatchCard, DispatchColumn, LoadCard, TruckCard } from "@/server/queries/dispatch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TrackingLinkButton } from "@/components/tracking/tracking-link-button";
import { intlLocale } from "@/i18n/config";

const COLUMNS: { key: DispatchColumn; dot: string }[] = [
  { key: "AVAILABLE", dot: "bg-emerald-500" },
  { key: "TO_PICKUP", dot: "bg-blue-500" },
  { key: "IN_TRANSIT", dot: "bg-violet-500" },
  { key: "DELIVERED", dot: "bg-amber-500" },
  { key: "OUT_OF_SERVICE", dot: "bg-rose-500" },
];

// Para onde cada tipo de card pode ir (o resto da operação continua na página da carga)
const LOAD_MOVES: Record<LoadCard["column"], LoadCard["column"][]> = {
  TO_PICKUP: ["IN_TRANSIT"],
  IN_TRANSIT: ["TO_PICKUP", "DELIVERED"],
  DELIVERED: ["IN_TRANSIT"],
};
const LOAD_STATUS = { TO_PICKUP: "BOOKED", IN_TRANSIT: "IN_TRANSIT", DELIVERED: "DELIVERED" } as const;
const TRUCK_MOVES: Record<TruckCard["column"], TruckCard["column"][]> = { AVAILABLE: ["OUT_OF_SERVICE"], OUT_OF_SERVICE: ["AVAILABLE"] };

const canMove = (card: DispatchCard, to: DispatchColumn) =>
  card.type === "load" ? (LOAD_MOVES[card.column] as DispatchColumn[]).includes(to) : (TRUCK_MOVES[card.column] as DispatchColumn[]).includes(to);
const cardKey = (c: DispatchCard) => (c.type === "load" ? `load-${c.routeId}` : `truck-${c.truckId}`);

type Filter = "all" | "free" | "late";

/**
 * Quadro de despacho: 5 colunas operacionais. Mover um card (arrastando ou pelo seletor)
 * grava na hora: status da carga (fechada → em trânsito → entregue) ou caminhão na oficina.
 */
export function DispatchBoard({ cards, canWrite, canBill, canFleet }: { cards: DispatchCard[]; canWrite: boolean; canBill: boolean; canFleet: boolean }) {
  const t = useTranslations("dispatch");
  const tAll = useTranslations();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dragging, setDragging] = useState<DispatchCard | null>(null);
  const [over, setOver] = useState<DispatchColumn | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [, start] = useTransition();

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (filter === "free" && c.column !== "AVAILABLE") return false;
      if (filter === "late" && !(c.type === "load" && c.late)) return false;
      if (!q) return true;
      return [c.truck, c.driver, c.type === "load" ? c.loadNumber : null, c.type === "load" ? c.customer : null].some((v) => v?.toLowerCase().includes(q));
    });
  }, [cards, query, filter]);

  const move = (card: DispatchCard, to: DispatchColumn) => {
    if (!canMove(card, to)) return void toast.error(t("cantMove"));
    setBusyKey(cardKey(card));
    start(async () => {
      const res =
        card.type === "load"
          ? await updateRouteStatus(card.routeId, LOAD_STATUS[to as LoadCard["column"]])
          : await setTruckOutOfService(card.truckId, to === "OUT_OF_SERVICE");
      setBusyKey(null);
      if (res.ok) {
        toast.success(t("moved", { column: t(`columns.${to}`) }));
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });
  };

  const counts = Object.fromEntries(COLUMNS.map((c) => [c.key, visible.filter((x) => x.column === c.key).length])) as Record<DispatchColumn, number>;
  const lateCount = cards.filter((c) => c.type === "load" && c.late).length;

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} className="pl-8" aria-label={t("search")} />
        </div>
        <div className="inline-flex rounded-lg bg-muted p-1" role="group" aria-label={t("filter")}>
          {(["all", "free", "late"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cn("rounded-md px-3 py-1 text-sm font-medium", filter === f ? "bg-background shadow-xs" : "text-muted-foreground hover:text-foreground")}
            >
              {t(`filters.${f}`)}
              {f === "late" && lateCount > 0 && <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 text-[11px] text-white tabular-nums">{lateCount}</span>}
            </button>
          ))}
        </div>
        <p className="ml-auto hidden text-xs text-muted-foreground lg:block">{t("dragHint")}</p>
      </div>

      <div className="grid gap-3 overflow-x-auto pb-2 md:grid-cols-[repeat(5,minmax(260px,1fr))]">
        {COLUMNS.map((col) => {
          const items = visible.filter((c) => c.column === col.key);
          const droppable = !!dragging && canMove(dragging, col.key);
          return (
            <section
              key={col.key}
              onDragOver={(e) => {
                if (!droppable) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                if (dragging && dragging.column !== col.key) move(dragging, col.key);
                setDragging(null);
              }}
              className={cn(
                "flex min-h-40 flex-col gap-2 rounded-xl border bg-muted/40 p-2 transition-colors",
                droppable && "border-dashed border-primary/50",
                over === col.key && "bg-primary/5 ring-2 ring-primary/30",
              )}
            >
              <header className="flex items-center gap-2 px-1 py-1">
                <span className={cn("size-2 rounded-full", col.dot)} />
                <h2 className="text-sm font-semibold">{t(`columns.${col.key}`)}</h2>
                <span className="ml-auto rounded-full bg-background px-2 text-xs font-medium text-muted-foreground tabular-nums">{counts[col.key]}</span>
              </header>
              {items.length === 0 ? (
                <p className="px-2 py-6 text-center text-xs text-muted-foreground">{t(`empty.${col.key}`)}</p>
              ) : (
                items.map((c) => (
                  <div
                    key={cardKey(c)}
                    draggable={(c.type === "load" ? canWrite : canFleet) && busyKey !== cardKey(c)}
                    onDragStart={() => setDragging(c)}
                    onDragEnd={() => {
                      setDragging(null);
                      setOver(null);
                    }}
                    className={cn("cursor-grab active:cursor-grabbing", busyKey === cardKey(c) && "pointer-events-none opacity-60")}
                  >
                    {c.type === "load" ? (
                      <LoadTile card={c} canWrite={canWrite} canBill={canBill} onMove={(to) => move(c, to)} />
                    ) : (
                      <TruckTile card={c} canWrite={canWrite} canFleet={canFleet} onMove={(to) => move(c, to)} />
                    )}
                  </div>
                ))
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function ComplianceDot({ level, blocked, label }: { level: ComplianceLevel; blocked?: boolean; label: string }) {
  if (level !== "CRITICAL" && level !== "WARNING") return null;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold", LEVEL_STYLE[level])} title={label}>
      <ShieldAlert className="size-3" />
      {blocked ? "DOT ✕" : "DOT"}
    </span>
  );
}

function DocBadges({ docs }: { docs: LoadCard["docs"] }) {
  const t = useTranslations("dispatch.docs");
  return (
    <div className="flex gap-1">
      {(["RATE_CON", "BOL", "POD"] as const).map((k) => (
        <span
          key={k}
          className={cn(
            "inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold",
            docs[k] ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground",
          )}
        >
          {docs[k] ? <CheckCircle2 className="size-3" /> : <Circle className="size-3" />}
          {t(k)}
        </span>
      ))}
    </div>
  );
}

function MoveSelect({ value, options, onMove }: { value: DispatchColumn; options: DispatchColumn[]; onMove: (to: DispatchColumn) => void }) {
  const t = useTranslations("dispatch");
  if (options.length === 0) return null;
  return (
    <Select value={value} onValueChange={(v) => v !== value && onMove(v as DispatchColumn)}>
      <SelectTrigger size="sm" className="h-7 w-auto gap-1 text-xs" aria-label={t("moveTo")} onPointerDown={(e) => e.stopPropagation()}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {[value, ...options].map((o) => (
          <SelectItem key={o} value={o} className="text-xs">
            {t(`columns.${o}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function LoadTile({ card, canWrite, canBill, onMove }: { card: LoadCard; canWrite: boolean; canBill: boolean; onMove: (to: DispatchColumn) => void }) {
  const t = useTranslations("dispatch");
  const tc = useTranslations("common");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [billing, startBilling] = useTransition();
  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  const invoice = () =>
    startBilling(async () => {
      const res = await generateInvoice(card.routeId, card.invoiceSuggestion);
      if (!res.ok) return void toast.error(tAll(res.error as never));
      toast.success(t("invoiced", { number: res.data?.number ?? "" }));
      // Fatura vai para broker/factoring nos EUA: sempre em inglês (a versão PT fica na página da carga)
      window.open(`/api/invoices/${res.data?.id}/pdf?lang=en`, "_blank", "noopener");
      router.refresh();
    });

  return (
    <article className={cn("grid gap-2 rounded-lg border bg-card p-3 shadow-xs", card.late && "border-rose-500/50")}>
      <div className="flex items-start gap-2">
        <span className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold">
          <Truck className="size-3" /> {card.truck}
        </span>
        <ComplianceDot level={card.truckCompliance} label={t("truckCompliance")} />
        <ComplianceDot level={card.driverCompliance} blocked={card.driverBlocked} label={card.driverBlocked ? t("driverBlocked") : t("driverCompliance")} />
        {card.late && (
          <Badge variant="destructive" className="ml-auto gap-1 text-[10px]">
            <AlertTriangle className="size-3" /> {t("late")}
          </Badge>
        )}
      </div>
      <Link href={`/routes/${card.routeId}`} className="grid gap-0.5 hover:underline" draggable={false}>
        <span className="flex items-center gap-1 text-sm font-medium">
          <span className="truncate">{card.origin}</span>
          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{card.destination}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {[card.driver ?? t("noDriver"), card.customer, card.loadNumber && `#${card.loadNumber}`].filter(Boolean).join(" · ")}
        </span>
      </Link>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold tabular-nums">{formatUsd(card.gross)}</span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatRate(card.rpm)}
          {tc("perMile")}
        </span>
      </div>

      {card.column === "TO_PICKUP" && card.pickupDate && (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {card.atPickup ? <MapPin className="size-3 text-blue-500" /> : <Clock className="size-3" />}
          {card.atPickup ? t("atPickup") : t("pickupOn", { date: fmt(card.pickupDate) })}
        </p>
      )}
      {card.column === "IN_TRANSIT" && card.progress !== null && (
        <div className="grid gap-1">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className={cn("h-full rounded-full", card.late ? "bg-rose-500" : "bg-violet-500")} style={{ width: `${Math.round(card.progress * 100)}%` }} />
          </div>
          {card.eta && <p className="text-xs text-muted-foreground">{t("eta", { date: fmt(card.eta) })}</p>}
        </div>
      )}

      {card.column !== "DELIVERED" && <TrackingLinkButton routeId={card.routeId} canWrite={canWrite} compact />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DocBadges docs={card.docs} />
        {canWrite && <MoveSelect value={card.column} options={LOAD_MOVES[card.column]} onMove={onMove} />}
      </div>
      {card.column === "DELIVERED" && canBill && (
        <Button size="sm" className="h-8" disabled={!card.docs.POD || billing} onClick={invoice} title={card.docs.POD ? undefined : t("needPod")}>
          {billing ? <Loader2 className="animate-spin" /> : <Receipt />} {card.docs.POD ? t("generateInvoice") : t("needPod")}
        </Button>
      )}
    </article>
  );
}

function TruckTile({ card, canWrite, canFleet, onMove }: { card: TruckCard; canWrite: boolean; canFleet: boolean; onMove: (to: DispatchColumn) => void }) {
  const t = useTranslations("dispatch");
  const idleHours = card.idleHours;
  return (
    <article className={cn("grid gap-2 rounded-lg border bg-card p-3 shadow-xs", card.column === "OUT_OF_SERVICE" && "border-rose-500/30")}>
      <div className="flex items-start gap-2">
        <span className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-semibold">
          <Truck className="size-3" /> {card.truck}
        </span>
        <ComplianceDot level={card.truckCompliance} label={t("truckCompliance")} />
        <ComplianceDot level={card.driverCompliance} blocked={card.driverBlocked} label={card.driverBlocked ? t("driverBlocked") : t("driverCompliance")} />
      </div>
      <p className="text-sm font-medium">{card.driver ?? t("noDriver")}</p>
      {card.driverBlocked && <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{t("driverBlocked")}</p>}
      {card.column === "AVAILABLE" ? (
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="size-3" />
          {card.lastCity ? t("idleAt", { city: card.lastCity, hours: idleHours ?? 0 }) : t("noHistory")}
        </p>
      ) : (
        <p className="flex items-start gap-1 text-xs text-rose-700 dark:text-rose-400">
          <Wrench className="mt-0.5 size-3 shrink-0" />
          {card.reason === "DVIR_DEFECT" ? t("dvirDefect", { note: card.defectNote ?? "—" }) : t("inShop")}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {card.column === "AVAILABLE" && canWrite && (
          <Button size="sm" className="h-8" asChild>
            <Link href={`/analyzer?truck=${card.truckId}`} draggable={false}>
              <Calculator /> {t("quoteAssign")}
            </Link>
          </Button>
        )}
        {canFleet && <MoveSelect value={card.column} options={TRUCK_MOVES[card.column]} onMove={onMove} />}
      </div>
    </article>
  );
}
