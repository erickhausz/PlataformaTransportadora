"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, RefreshCw } from "lucide-react";
import type { DieselRegionPrice } from "@/server/eia-diesel";
import { Button } from "@/components/ui/button";

/** Força a consulta à EIA (ignora o cache) e atualiza a tela com os preços novos. */
export function DieselSyncButton({
  onSynced,
  size = "sm",
  variant = "outline",
}: {
  onSynced?: (prices: DieselRegionPrice[]) => void;
  size?: "sm" | "default";
  variant?: "outline" | "ghost" | "secondary";
}) {
  const t = useTranslations("diesel");
  const router = useRouter();
  const [pending, start] = useTransition();

  const sync = () =>
    start(async () => {
      const res = await fetch("/api/diesel/sync", { method: "POST" }).catch(() => null);
      const body = (await res?.json().catch(() => null)) as { prices?: DieselRegionPrice[]; error?: string } | null;
      if (!res?.ok || !body?.prices) {
        toast.error(body?.error === "missing_key" ? t("missingKey") : t("unavailable"));
        return;
      }
      const us = body.prices.find((p) => p.region === "US Average") ?? body.prices[0];
      toast.success(t("synced", { price: us ? `$${us.price.toFixed(3)}` : "—" }));
      onSynced?.(body.prices);
      router.refresh();
    });

  return (
    <Button type="button" size={size} variant={variant} onClick={sync} disabled={pending}>
      {pending ? <Loader2 className="animate-spin" /> : <RefreshCw />}
      {t("syncButton")}
    </Button>
  );
}
