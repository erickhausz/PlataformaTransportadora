"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Delete, Loader2, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { driverLogin } from "@/server/actions/driver";
import { Button } from "@/components/ui/button";

/** Escolha do nome + teclado numérico grande para o PIN de 4 dígitos. */
export function DriverLoginForm({ drivers, preselected }: { drivers: { id: string; name: string; hasPin: boolean }[]; preselected: string | null }) {
  const t = useTranslations("driverApp.login");
  const tAll = useTranslations();
  const router = useRouter();
  const [driverId, setDriverId] = useState<string | null>(preselected);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const driver = drivers.find((d) => d.id === driverId);

  const press = (digit: string) => {
    if (pending) return;
    setError(null);
    const next = (pin + digit).slice(0, 4);
    setPin(next);
    if (next.length === 4 && driverId) {
      start(async () => {
        const res = await driverLogin({ driverId, pin: next });
        if (res.ok) router.replace("/driver");
        else {
          setError(tAll(res.error as never));
          setPin("");
        }
      });
    }
  };

  if (!driver) {
    return (
      <div className="grid gap-2">
        <p className="mb-1 text-center text-sm text-muted-foreground">{t("pickName")}</p>
        {drivers.map((d) => (
          <button
            key={d.id}
            type="button"
            disabled={!d.hasPin}
            onClick={() => setDriverId(d.id)}
            className="flex h-14 items-center gap-3 rounded-xl border bg-card px-4 text-left font-medium shadow-xs active:scale-[0.99] disabled:opacity-50"
          >
            <UserRound className="size-5 text-primary" />
            <span className="flex-1">{d.name}</span>
            {!d.hasPin && <span className="text-xs font-normal text-muted-foreground">{t("noPin")}</span>}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="grid justify-items-center gap-5">
      <div className="flex w-full items-center gap-2">
        {!preselected && (
          <Button variant="ghost" size="icon" onClick={() => (setDriverId(null), setPin(""), setError(null))} aria-label={t("back")}>
            <ArrowLeft />
          </Button>
        )}
        <p className="flex-1 text-center font-medium">{driver.name}</p>
        {!preselected && <span className="size-9" />}
      </div>
      <p className="text-sm text-muted-foreground">{t("enterPin")}</p>
      <div className="flex gap-3" aria-live="polite">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cn("size-4 rounded-full border-2 border-primary", i < pin.length && "bg-primary")} />
        ))}
      </div>
      <p className="min-h-5 text-sm font-medium text-status-critical">{pending ? <Loader2 className="size-5 animate-spin text-primary" /> : error}</p>
      <div className="grid w-full grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"].map((k) =>
          k === "" ? (
            <span key="blank" />
          ) : (
            <button
              key={k}
              type="button"
              disabled={pending}
              onClick={() => (k === "del" ? setPin((p) => p.slice(0, -1)) : press(k))}
              className="flex h-16 items-center justify-center rounded-2xl border bg-card text-2xl font-semibold shadow-xs active:bg-muted"
              aria-label={k === "del" ? t("erase") : k}
            >
              {k === "del" ? <Delete className="size-6" /> : k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
