"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Languages } from "lucide-react";
import { setLocale } from "@/server/actions/locale";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Alterna EN-US ⇄ PT-BR com um clique: grava o cookie e re-renderiza no servidor. */
export function LocaleToggle() {
  const locale = useLocale();
  const t = useTranslations("header");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const next = locale === "en" ? "pt" : "en";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          disabled={pending}
          aria-label={t("language")}
          onClick={() =>
            startTransition(async () => {
              await setLocale(next);
              router.refresh();
            })
          }
          className="gap-1.5 font-medium"
        >
          <Languages />
          <span>{locale === "en" ? "EN" : "PT"}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{next === "pt" ? "Português (BR)" : "English (US)"}</TooltipContent>
    </Tooltip>
  );
}
