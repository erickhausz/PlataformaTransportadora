"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { LEVEL_STYLE, complianceLevel, daysUntil, type ExpiryField } from "@/lib/compliance";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/forms/field";

/** Selo verde/âmbar/vermelho ao lado de uma data de vencimento. */
export function ExpiryBadge({ date }: { date: string | null }) {
  const t = useTranslations("compliance");
  const level = complianceLevel(date);
  if (level === "MISSING") return <span className={cn("rounded border px-1.5 text-[10px] font-semibold", LEVEL_STYLE.MISSING)}>{t("missing")}</span>;
  const days = daysUntil(date!);
  return (
    <span className={cn("rounded border px-1.5 text-[10px] font-semibold tabular-nums", LEVEL_STYLE[level])}>
      {days < 0 ? t("expiredAgo", { days: -days }) : days === 0 ? t("today") : t("inDays", { days })}
    </span>
  );
}

/** Campos de data de vencimento (inputs nativos com o nome do campo, para o FormData do formulário). */
export function ExpiryFields({ fields, values }: { fields: readonly ExpiryField[]; values: Partial<Record<ExpiryField, string | null>> }) {
  const t = useTranslations("compliance");
  const [dates, setDates] = useState(values);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {fields.map((f) => (
        <Field key={f} name={f} label={t(`fields.${f}`)}>
          <Input id={f} name={f} type="date" value={dates[f] ?? ""} onChange={(e) => setDates((d) => ({ ...d, [f]: e.target.value || null }))} />
          <ExpiryBadge date={dates[f] ?? null} />
        </Field>
      ))}
    </div>
  );
}
