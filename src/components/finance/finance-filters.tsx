"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { PERIODS, toIsoDate } from "@/lib/finance/period";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";

interface Props {
  trucks: { id: string; unitNumber: string }[];
  period: string;
  from: Date | string;
  to: Date | string;
  truck: string;
  includeProjected: boolean;
}

/**
 * Filtro global do financeiro (período + escopo + previstos). Vive na URL, então
 * dashboard, lançamentos e DRE mantêm o mesmo recorte ao navegar entre eles.
 */
export function FinanceFilters({ trucks, period, from, to, truck, includeProjected }: Props) {
  const t = useTranslations("filters");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const update = (patch: Record<string, string | null>) => {
    const sp = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") sp.delete(k);
      else sp.set(k, v);
    }
    startTransition(() => router.replace(`${pathname}?${sp.toString()}`, { scroll: false }));
  };

  const fromIso = typeof from === "string" ? from : toIsoDate(from);
  const toIso = typeof to === "string" ? to : toIsoDate(to);

  return (
    <div className="no-print mb-5 flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3">
      <div className="grid gap-1.5">
        <Label htmlFor="f-period" className="text-xs text-muted-foreground">
          {t("period")}
        </Label>
        <Select
          value={period}
          onValueChange={(v) => update(v === "custom" ? { period: v, from: fromIso, to: toIso } : { period: v, from: null, to: null })}
        >
          <SelectTrigger id="f-period" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PERIODS.map((p) => (
              <SelectItem key={p} value={p}>
                {t(`periods.${p}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {period === "custom" && (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="f-from" className="text-xs text-muted-foreground">
              {t("from")}
            </Label>
            <Input id="f-from" type="date" className="w-40" defaultValue={fromIso} onChange={(e) => e.target.value && update({ from: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="f-to" className="text-xs text-muted-foreground">
              {t("to")}
            </Label>
            <Input id="f-to" type="date" className="w-40" defaultValue={toIso} onChange={(e) => e.target.value && update({ to: e.target.value })} />
          </div>
        </>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="f-truck" className="text-xs text-muted-foreground">
          {t("truck")}
        </Label>
        <Select value={truck} onValueChange={(v) => update({ truck: v === "all" ? null : v })}>
          <SelectTrigger id="f-truck" className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allFleet")}</SelectItem>
            <SelectItem value="overhead">{t("overheadOnly")}</SelectItem>
            <SelectSeparator />
            {trucks.map((tr) => (
              <SelectItem key={tr.id} value={tr.id}>
                {tr.unitNumber}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex h-8 items-center gap-2">
        <Switch id="f-projected" checked={includeProjected} onCheckedChange={(v) => update({ projected: v ? "1" : null })} />
        <Label htmlFor="f-projected" className="text-sm font-normal">
          {t("includeProjected")}
        </Label>
      </div>

      {pending && <Loader2 className="mb-2 size-4 animate-spin text-muted-foreground" />}
    </div>
  );
}
