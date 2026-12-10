"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { CloudOff, FileText, Image as ImageIcon, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

type Doc = { id: string; type: string; name: string; mime: string; expiresAt: string | null; vehicle: string };

const DOCS_CACHE = "driver-docs-v1";
const urlFor = (id: string) => `/api/driver/documents/${id}`;

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/**
 * Porta-luvas digital (somente leitura). Ao abrir a tela, pede ao Service Worker para
 * guardar todos os documentos: depois abrem sem sinal numa balança ou fiscalização do DOT.
 */
export function DocumentsTab({ docs, hasVehicle }: { docs: Doc[]; hasVehicle: boolean }) {
  const t = useTranslations("driverApp.docs");
  const tType = useTranslations("vehicleDocs.types");
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [cached, setCached] = useState<Set<string>>(new Set());
  const [viewing, setViewing] = useState<Doc | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    const urls = docs.map((d) => urlFor(d.id));
    navigator.serviceWorker?.controller?.postMessage({ type: "CACHE_DOCS", urls });
    let alive = true;
    // Confere o que já está salvo para mostrar o selo "offline" (o cache enche em segundo plano)
    const check = async () => {
      if (!("caches" in window)) return;
      const cache = await caches.open(DOCS_CACHE);
      const hits = await Promise.all(urls.map((u) => cache.match(u).then((r) => (r ? u : null))));
      if (alive) setCached(new Set(hits.filter((h): h is string => !!h)));
    };
    const timer = setTimeout(check, 1500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [docs]);

  if (!hasVehicle) return <p className="mt-6 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{t("noVehicle")}</p>;

  return (
    <div className="grid gap-3">
      <div className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", online ? "bg-card" : "border-status-warning/60 bg-status-warning/15")}>
        {online ? <ShieldCheck className="size-4 text-status-good" /> : <CloudOff className="size-4" />}
        {online ? t("offlineReady") : t("offlineMode")}
      </div>

      {docs.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        docs.map((d) => {
          const expired = d.expiresAt !== null && d.expiresAt < today;
          return (
            <button
              key={d.id}
              type="button"
              onClick={() => setViewing(d)}
              className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left shadow-xs active:scale-[0.99]"
            >
              {d.mime === "application/pdf" ? <FileText className="size-7 shrink-0 text-primary" /> : <ImageIcon className="size-7 shrink-0 text-primary" />}
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{tType(d.type as never)}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {d.vehicle} · {d.name}
                </span>
                {d.expiresAt && (
                  <span className={cn("mt-0.5 flex items-center gap-1 text-xs", expired ? "font-semibold text-status-critical" : "text-muted-foreground")}>
                    {expired && <TriangleAlert className="size-3" />}
                    {expired ? t("expired", { date: d.expiresAt }) : t("expires", { date: d.expiresAt })}
                  </span>
                )}
              </span>
              {cached.has(urlFor(d.id)) && <Badge variant="outline">{t("offline")}</Badge>}
            </button>
          );
        })
      )}

      {viewing && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black" role="dialog" aria-modal aria-label={viewing.name}>
          <div className="flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2 text-white">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{tType(viewing.type as never)}</span>
            <button type="button" onClick={() => setViewing(null)} className="rounded-full bg-white/15 p-2" aria-label={t("close")}>
              <X className="size-5" />
            </button>
          </div>
          {viewing.mime === "application/pdf" ? (
            <iframe src={urlFor(viewing.id)} title={viewing.name} className="w-full flex-1 bg-white" />
          ) : (
            <div className="flex flex-1 items-center justify-center overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element -- arquivo servido pelo app e guardado offline pelo SW */}
              <img src={urlFor(viewing.id)} alt={viewing.name} className="max-h-full w-full object-contain" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
