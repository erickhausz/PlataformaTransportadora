"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Download, Share, SquarePlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const DISMISS_KEY = "driver-install-dismissed";

/** Registra o Service Worker (cache offline dos documentos do caminhão). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => null);
    }
  }, []);
  return null;
}

const subscribeNone = () => () => {};

/**
 * Banner discreto para instalar o app: no Android usa o prompt nativo; no iPhone explica o
 * caminho Compartilhar → Adicionar à Tela de Início (o Safari não tem prompt). Some quando
 * o app já está instalado ou depois de dispensado.
 */
export function InstallBanner() {
  const t = useTranslations("driverApp.install");
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [dismissed, setDismissed] = useState(false);
  // Estado do navegador lido sem setState em efeito (renderiza nada no servidor)
  const env = useSyncExternalStore(
    subscribeNone,
    () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const wasDismissed = localStorage.getItem(DISMISS_KEY) === "1";
      return `${standalone ? 1 : 0}${ios ? 1 : 0}${wasDismissed ? 1 : 0}`;
    },
    () => "100",
  );
  const [standalone, ios, wasDismissed] = env.split("").map((c) => c === "1");

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (standalone || wasDismissed || dismissed || (!ios && !prompt)) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };

  return (
    <div className="mx-3 mt-3 flex items-start gap-3 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-sm">
      <SquarePlus className="mt-0.5 size-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{t("title")}</p>
        {ios ? (
          <p className="text-xs text-muted-foreground">
            {t("iosHint1")} <Share className="inline size-3.5" /> {t("iosHint2")}
          </p>
        ) : (
          <Button
            size="sm"
            className="mt-1.5 h-8"
            onClick={async () => {
              await prompt?.prompt();
              setPrompt(null);
            }}
          >
            <Download /> {t("install")}
          </Button>
        )}
      </div>
      <button type="button" onClick={dismiss} aria-label={t("dismiss")} className="rounded p-1 text-muted-foreground hover:bg-muted">
        <X className="size-4" />
      </button>
    </div>
  );
}
