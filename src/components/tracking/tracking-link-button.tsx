"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Check, ChevronDown, ExternalLink, Link2, Loader2 } from "lucide-react";
import { getTrackingToken, setTracking } from "@/server/actions/tracking";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";

const linkFor = (token: string) => `${window.location.origin}/track/${token}`;

/**
 * "Copiar link de rastreio (Broker)": copia o link público da carga e, no menu ao lado,
 * permite desligar o link ou liberar o POD assinado para o broker baixar.
 */
export function TrackingLinkButton({ routeId, canWrite, compact = false }: { routeId: string; canWrite: boolean; compact?: boolean }) {
  const t = useTranslations("tracking");
  const tAll = useTranslations();
  const [copied, setCopied] = useState(false);
  const [state, setState] = useState<{ token: string; enabled: boolean; showPod: boolean } | null>(null);
  const [pending, start] = useTransition();

  const load = async () => {
    if (state) return state;
    const res = await getTrackingToken(routeId);
    if (!res.ok || !res.data) {
      toast.error(tAll((res.ok ? "common.error" : res.error) as never));
      return null;
    }
    setState(res.data);
    return res.data;
  };

  const copy = () =>
    start(async () => {
      const s = await load();
      if (!s) return;
      if (!s.enabled) return void toast.error(t("disabledHint"));
      await navigator.clipboard.writeText(linkFor(s.token)).catch(() => null);
      setCopied(true);
      toast.success(t("copied"));
      setTimeout(() => setCopied(false), 2000);
    });

  const toggle = (patch: { enabled?: boolean; showPod?: boolean }) =>
    start(async () => {
      const res = await setTracking(routeId, patch);
      if (res.ok) setState((s) => (s ? { ...s, ...patch } : s));
      else toast.error(tAll(res.error as never));
    });

  return (
    <div className="inline-flex" onPointerDown={(e) => e.stopPropagation()}>
      <Button type="button" variant="outline" size={compact ? "sm" : "default"} className={canWrite ? "rounded-r-none" : ""} onClick={copy} disabled={pending} draggable={false}>
        {pending && !state ? <Loader2 className="animate-spin" /> : copied ? <Check className="text-emerald-600" /> : <Link2 />}
        {copied ? t("copiedShort") : compact ? t("copyShort") : t("copy")}
      </Button>
      {canWrite && (
        <Popover onOpenChange={(o) => o && start(async () => void (await load()))}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size={compact ? "icon-sm" : "icon"} className="rounded-l-none border-l-0" aria-label={t("settings")}>
              <ChevronDown />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72">
            {!state ? (
              <Loader2 className="mx-auto size-4 animate-spin" />
            ) : (
              <>
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={state.enabled} onCheckedChange={(v) => toggle({ enabled: v })} disabled={pending} />
                  <span>
                    <span className="font-medium">{t("enabled")}</span>
                    <span className="block text-xs text-muted-foreground">{t("enabledHint")}</span>
                  </span>
                </label>
                <label className="flex items-start gap-3 text-sm">
                  <Switch checked={state.showPod} onCheckedChange={(v) => toggle({ showPod: v })} disabled={pending || !state.enabled} />
                  <span>
                    <span className="font-medium">{t("showPod")}</span>
                    <span className="block text-xs text-muted-foreground">{t("showPodHint")}</span>
                  </span>
                </label>
                {state.enabled && (
                  <a href={`/track/${state.token}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    <ExternalLink className="size-3" /> {t("preview")}
                  </a>
                )}
              </>
            )}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
