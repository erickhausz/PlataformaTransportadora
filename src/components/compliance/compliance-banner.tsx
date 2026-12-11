"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CalendarClock, ChevronDown, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { LEVEL_STYLE } from "@/lib/compliance";
import { updateExpiry } from "@/server/actions/compliance";
import type { ComplianceItem } from "@/server/queries/compliance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const HREF = { driver: "/fleet/drivers", truck: "/fleet/trucks", trailer: "/fleet/trailers" } as const;
const COLLAPSED = 4;

/**
 * Widget de compliance DOT/FMCSA: o que está vencido ou vence em até 30 dias, do mais urgente
 * ao menos urgente, com atalho para lançar a nova data de validade.
 */
export function ComplianceBanner({ items, canWrite }: { items: ComplianceItem[]; canWrite: boolean }) {
  const t = useTranslations("compliance");
  const [expanded, setExpanded] = useState(false);

  if (items.length === 0) {
    return (
      <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-2.5 text-sm text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="size-4" /> {t("allClear")}
      </div>
    );
  }

  const critical = items.filter((i) => i.level === "CRITICAL").length;
  const shown = expanded ? items : items.slice(0, COLLAPSED);

  return (
    <section className={cn("mb-4 overflow-hidden rounded-xl border", critical ? "border-rose-500/40" : "border-amber-500/40")}>
      <header className={cn("flex flex-wrap items-center gap-2 px-4 py-2.5", critical ? "bg-rose-500/10" : "bg-amber-500/10")}>
        <ShieldAlert className={cn("size-4", critical ? "text-rose-600 dark:text-rose-400" : "text-amber-600 dark:text-amber-400")} />
        <p className="text-sm font-semibold">{t("title")}</p>
        <p className="text-xs text-muted-foreground">{t("summary", { critical, warning: items.length - critical })}</p>
      </header>
      <ul className="divide-y bg-card">
        {shown.map((i) => (
          <li key={`${i.kind}-${i.id}-${i.field}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
            <span className={cn("rounded-md border px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap tabular-nums", LEVEL_STYLE[i.level])}>
              {i.days! < 0 ? t("expiredAgo", { days: -i.days! }) : i.days === 0 ? t("today") : t("inDays", { days: i.days! })}
            </span>
            <Link href={`${HREF[i.kind]}/${i.id}`} className="font-medium hover:underline">
              {t(`kind.${i.kind}`)} {i.label}
            </Link>
            <span className="text-muted-foreground">{t(`fields.${i.field}`)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{i.expiresAt}</span>
            {canWrite && <RenewButton item={i} />}
          </li>
        ))}
      </ul>
      {items.length > COLLAPSED && (
        <button type="button" onClick={() => setExpanded((e) => !e)} className="flex w-full items-center justify-center gap-1 border-t bg-card py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
          {expanded ? t("showLess") : t("showAll", { count: items.length })}
          <ChevronDown className={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
        </button>
      )}
    </section>
  );
}

function RenewButton({ item }: { item: ComplianceItem }) {
  const t = useTranslations("compliance");
  const tAll = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      const res = await updateExpiry({ kind: item.kind, id: item.id, field: item.field, date } as Parameters<typeof updateExpiry>[0]);
      if (res.ok) {
        toast.success(t("renewed"));
        setOpen(false);
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline" className="ml-auto h-7">
          <CalendarClock /> {t("renew")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64">
        <p className="text-sm font-medium">{t("newDate", { field: t(`fields.${item.field}`) })}</p>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t("newDateLabel")} />
        <Button size="sm" disabled={!date || pending} onClick={save}>
          {pending && <Loader2 className="animate-spin" />} {tAll("common.save")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}
