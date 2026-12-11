"use client";

import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { intlLocale } from "@/i18n/config";

/** Ordem de exibição começando na segunda (0 = domingo no JavaScript). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function weekdayShort(day: number, locale: string) {
  // 2024-01-07 foi domingo: soma o dia para obter o nome curto no idioma
  return new Intl.DateTimeFormat(intlLocale(locale), { weekday: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(2024, 0, 7 + day)))
    .replace(".", "");
}

/** Seleção de dias da semana em botões; com `name`, envia campos hidden para formulários. */
export function WeekdayPicker({ value, onChange, name }: { value: number[]; onChange: (days: number[]) => void; name?: string }) {
  const locale = useLocale();
  return (
    <div className="flex flex-wrap gap-1.5">
      {WEEK_ORDER.map((d) => {
        const on = value.includes(d);
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== d) : [...value, d])}
            className={cn(
              "h-8 min-w-11 rounded-md border px-2 text-xs font-medium capitalize transition-colors",
              on ? "border-primary bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-muted",
            )}
          >
            {weekdayShort(d, locale)}
          </button>
        );
      })}
      {name && value.map((d) => <input key={d} type="hidden" name={name} value={d} />)}
    </div>
  );
}

export function WeekdayBadges({ days }: { days: number[] }) {
  const locale = useLocale();
  return (
    <span className="inline-flex flex-wrap gap-1">
      {WEEK_ORDER.filter((d) => days.includes(d)).map((d) => (
        <span key={d} className="rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary capitalize">
          {weekdayShort(d, locale)}
        </span>
      ))}
    </span>
  );
}
