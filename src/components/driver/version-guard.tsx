"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
const CHECK_EVERY_MS = 5 * 60 * 1000;

/** Apaga as telas guardadas pelo Service Worker (os documentos offline só quando sai de vez). */
async function clearCaches(keepDocs: boolean) {
  if (!("caches" in window)) return;
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith("driver-") && !(keepDocs && k.startsWith("driver-docs"))).map((k) => caches.delete(k)));
}

/**
 * Guarda do app do motorista. Confere com o servidor ao abrir, ao voltar para o app e a
 * cada 5 minutos:
 * - versão nova publicada → tela de bloqueio até tocar em "Atualizar" (evita o motorista
 *   usar telas antigas que já não batem com o servidor);
 * - sessão inválida (motorista desativado ou PIN/link revogado) → apaga as telas guardadas
 *   e volta para o login.
 */
export function VersionGuard() {
  const t = useTranslations("driverApp.update");
  const [outdated, setOutdated] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let stopped = false;
    const check = async () => {
      if (stopped || !navigator.onLine) return;
      try {
        const res = await fetch("/api/driver/status", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json()) as { version: string; authorized: boolean };
        if (!body.authorized) {
          await clearCaches(false);
          window.location.replace("/driver/login");
          return;
        }
        if (body.version !== APP_VERSION) setOutdated(true);
      } catch {
        // sem sinal: continua usando o app (documentos offline)
      }
    };
    check();
    const onVisible = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(check, CHECK_EVERY_MS);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, []);

  const update = async () => {
    setUpdating(true);
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
      await clearCaches(true);
    } finally {
      window.location.reload();
    }
  };

  if (!outdated) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-6 backdrop-blur" role="alertdialog" aria-modal aria-labelledby="update-title">
      <div className="grid max-w-sm justify-items-center gap-4 text-center">
        <RefreshCw className="size-12 text-primary" />
        <h2 id="update-title" className="text-xl font-semibold">
          {t("title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("body")}</p>
        <Button className="h-14 w-full text-base" onClick={update} disabled={updating}>
          {updating ? <Loader2 className="animate-spin" /> : <RefreshCw />} {t("button")}
        </Button>
      </div>
    </div>
  );
}
