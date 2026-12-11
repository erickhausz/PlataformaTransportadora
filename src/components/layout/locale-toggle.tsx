"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Check, Languages } from "lucide-react";
import { setLocale } from "@/server/actions/locale";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const OPTIONS = [
  { code: "en", short: "EN", label: "English (US)" },
  { code: "pt", short: "PT", label: "Português (BR)" },
  { code: "es", short: "ES", label: "Español" },
] as const;

/** Seletor de idioma (EN / PT / ES): grava o cookie e re-renderiza no servidor. */
export function LocaleToggle() {
  const locale = useLocale();
  const t = useTranslations("header");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const current = OPTIONS.find((o) => o.code === locale) ?? OPTIONS[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" disabled={pending} aria-label={t("language")} className="gap-1.5 font-medium">
          <Languages />
          <span>{current.short}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {OPTIONS.map((o) => (
          <DropdownMenuItem
            key={o.code}
            onSelect={() =>
              startTransition(async () => {
                await setLocale(o.code);
                router.refresh();
              })
            }
          >
            <span className="w-6 text-xs font-semibold text-muted-foreground">{o.short}</span>
            {o.label}
            {o.code === locale && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
