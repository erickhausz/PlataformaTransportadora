"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { RouteStatus } from "@/generated/prisma/enums";
import { updateRouteStatus } from "@/server/actions/routes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const STATUSES: RouteStatus[] = ["PLANNED", "DRAFT", "BOOKED", "IN_TRANSIT", "DELIVERED", "INVOICED", "PAID", "CANCELLED"];

export function RouteStatusSelect({ id, status, disabled }: { id: string; status: RouteStatus; disabled?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <Select
      value={status}
      disabled={disabled || pending}
      onValueChange={(v) =>
        startTransition(async () => {
          const res = await updateRouteStatus(id, v as RouteStatus);
          if (res.ok) {
            toast.success(t("routes.statusUpdated"));
            router.refresh();
          } else toast.error(t(res.error as never));
        })
      }
    >
      <SelectTrigger size="sm" className="w-36" aria-label={t("common.status")}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {STATUSES.map((s) => (
          <SelectItem key={s} value={s}>
            {t(`enums.routeStatus.${s}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
