"use client";

import { useTranslations } from "next-intl";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Proposta comercial em PDF para enviar ao cliente (abre para conferir ou baixa direto). */
export function ProposalButtons({ routeId }: { routeId: string }) {
  const t = useTranslations("proposal");
  const url = (lang: "en" | "pt" | "es", download = false) => `/api/routes/${routeId}/proposal?lang=${lang}${download ? "&download=1" : ""}`;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          <FileText /> {t("button")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel>{t("open")}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={url("en")} target="_blank" rel="noopener noreferrer">
            🇺🇸 {t("english")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={url("pt")} target="_blank" rel="noopener noreferrer">
            🇧🇷 {t("portuguese")}
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={url("es")} target="_blank" rel="noopener noreferrer">
            🇪🇸 Español
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("download")}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <a href={url("en", true)}>⬇ {t("english")} (PDF)</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={url("pt", true)}>⬇ {t("portuguese")} (PDF)</a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={url("es", true)}>⬇ Español (PDF)</a>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
