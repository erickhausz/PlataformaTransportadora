"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Navigation } from "lucide-react";
import { cn } from "@/lib/utils";

export type NavTarget = { label: string; lat?: number | null; lon?: number | null };
type NavApp = "auto" | "google" | "waze" | "apple";
type Platform = "android" | "ios" | "other";

const PREF_KEY = "driver-nav-app";
const PREF_EVENT = "driver-nav-app-change";
const APPS: NavApp[] = ["auto", "google", "waze", "apple"];

/**
 * Link de navegação para o destino:
 * - "auto" (padrão do celular): no Android usa geo:, que abre o app de rota padrão ou o
 *   seletor (Google Maps, Waze…); no iPhone abre o Apple Maps (o iOS não tem geo:);
 * - ou um app fixo escolhido pelo motorista (guardado no aparelho).
 */
export function navUrl(target: NavTarget, app: NavApp, platform: Platform) {
  const has = typeof target.lat === "number" && typeof target.lon === "number";
  const ll = has ? `${target.lat},${target.lon}` : "";
  const q = encodeURIComponent(target.label);
  const resolved = app === "auto" ? (platform === "android" ? "geo" : platform === "ios" ? "apple" : "google") : app;
  switch (resolved) {
    case "geo":
      return has ? `geo:${ll}?q=${ll}(${q})` : `geo:0,0?q=${q}`;
    case "waze":
      return has ? `https://waze.com/ul?ll=${ll}&navigate=yes` : `https://waze.com/ul?q=${q}&navigate=yes`;
    case "apple":
      return `https://maps.apple.com/?daddr=${has ? ll : q}&dirflg=d`;
    default:
      return `https://www.google.com/maps/dir/?api=1&destination=${has ? ll : q}&travelmode=driving`;
  }
}

const subscribePref = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(PREF_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(PREF_EVENT, cb);
  };
};
const noop = () => () => {};

export function useNavPrefs() {
  const app = useSyncExternalStore(subscribePref, () => (localStorage.getItem(PREF_KEY) as NavApp | null) ?? "auto", () => "auto" as NavApp);
  const platform = useSyncExternalStore<Platform>(
    noop,
    () => (/android/i.test(navigator.userAgent) ? "android" : /iphone|ipad|ipod/i.test(navigator.userAgent) ? "ios" : "other"),
    () => "other",
  );
  const setApp = (next: NavApp) => {
    localStorage.setItem(PREF_KEY, next);
    window.dispatchEvent(new Event(PREF_EVENT));
  };
  return { app: APPS.includes(app) ? app : "auto", platform, setApp };
}

/** Botão grande "Ir para…" com o endereço do próximo destino. */
export function NavigateButton({ target, title, className }: { target: NavTarget; title: string; className?: string }) {
  const { app, platform } = useNavPrefs();
  return (
    <a
      href={navUrl(target, app, platform)}
      target={app === "auto" && platform !== "other" ? undefined : "_blank"}
      rel="noopener noreferrer"
      className={cn(
        "flex min-h-16 items-center gap-3 rounded-2xl bg-blue-600 px-4 py-3 text-white shadow-md active:scale-[0.99]",
        className,
      )}
    >
      <Navigation className="size-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-tight font-semibold">{title}</span>
        <span className="block truncate text-sm opacity-90">{target.label}</span>
      </span>
    </a>
  );
}

/** Escolha do app de rota (fica salva no celular). */
export function NavAppPicker() {
  const t = useTranslations("driverApp.nav");
  const { app, setApp } = useNavPrefs();
  return (
    <label className="flex items-center justify-end gap-2 px-1 text-xs text-muted-foreground">
      {t("openWith")}
      <select value={app} onChange={(e) => setApp(e.target.value as NavApp)} className="rounded-md border bg-background px-2 py-1 text-xs">
        {APPS.map((a) => (
          <option key={a} value={a}>
            {t(`apps.${a}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Link pequeno de navegação (ícone) para pontos da lista. */
export function NavigateIcon({ target, label }: { target: NavTarget; label: string }) {
  const { app, platform } = useNavPrefs();
  return (
    <a href={navUrl(target, app, platform)} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-primary" aria-label={label}>
      <Navigation className="size-4" />
    </a>
  );
}
