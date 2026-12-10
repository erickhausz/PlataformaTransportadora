"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Copy, KeyRound, Link2, Loader2, ShieldOff, Smartphone } from "lucide-react";
import { regenerateDriverLink, revokeDriverAccess, setDriverPin } from "@/server/actions/driver-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormSection } from "@/components/forms/field";

const subscribeNone = () => () => {};

/** Acesso do motorista ao app (/driver): PIN de 4 dígitos e link pessoal. */
export function DriverAccessCard({
  driverId,
  companyId,
  appUrl,
  hasPin,
  token,
  lastLoginAt,
}: {
  driverId: string;
  companyId: string;
  /** Endereço exclusivo do app do motorista (DRIVER_APP_URL); sem ele, usa o domínio atual */
  appUrl: string | null;
  hasPin: boolean;
  token: string | null;
  lastLoginAt: string | null;
}) {
  const t = useTranslations("driverAccess");
  const tAll = useTranslations();
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [pending, start] = useTransition();
  const currentOrigin = useSyncExternalStore(subscribeNone, () => window.location.origin, () => "");
  const origin = appUrl ?? currentOrigin;
  const companyLink = `${origin}/driver/login?c=${companyId}`;
  const personalLink = token ? `${origin}/driver/login?t=${token}` : null;

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(success);
        after?.();
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text).catch(() => null);
    toast.success(t("copied"));
  };

  const linkRow = (label: string, url: string) => (
    <div className="grid gap-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex gap-2">
        <Input readOnly value={url} className="font-mono text-xs" onFocus={(e) => e.target.select()} />
        <Button type="button" variant="outline" size="icon" onClick={() => copy(url)} aria-label={t("copy")}>
          <Copy />
        </Button>
      </div>
    </div>
  );

  return (
    <FormSection title={t("title")} description={t("subtitle")}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Smartphone className="size-4 text-primary" />
        <span>{hasPin ? t("pinSet") : t("pinMissing")}</span>
        {lastLoginAt && <span className="text-xs text-muted-foreground">· {t("lastLogin", { date: new Date(lastLoginAt).toLocaleString() })}</span>}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="grid gap-1">
          <label htmlFor="driver-pin" className="text-xs font-medium text-muted-foreground">
            {hasPin ? t("changePin") : t("newPin")}
          </label>
          <Input
            id="driver-pin"
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="••••"
            className="w-28 text-center font-mono text-lg tracking-[0.5em]"
          />
        </div>
        <Button type="button" disabled={pending || pin.length !== 4} onClick={() => run(() => setDriverPin(driverId, pin), t("pinSaved"), () => setPin(""))}>
          {pending ? <Loader2 className="animate-spin" /> : <KeyRound />} {t("savePin")}
        </Button>
      </div>
      {linkRow(t("companyLink"), companyLink)}
      {personalLink ? linkRow(t("personalLink"), personalLink) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={pending} onClick={() => run(() => regenerateDriverLink(driverId), token ? t("linkRegenerated") : t("linkCreated"))}>
          <Link2 /> {token ? t("regenerateLink") : t("createLink")}
        </Button>
        {(hasPin || token) && (
          <Button
            type="button"
            variant="ghost"
            className="text-status-critical"
            disabled={pending}
            onClick={() => confirm(t("revokeConfirm")) && run(() => revokeDriverAccess(driverId), t("revoked"))}
          >
            <ShieldOff /> {t("revoke")}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{t("howTo")}</p>
    </FormSection>
  );
}
