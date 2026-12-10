"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** `doc` aponta para documentos operacionais (/api/documents/view: veículo, carga, DVIR, gasto do motorista). */
export type ReceiptRef = { id?: string; path?: string; mime: string | null; name: string | null; doc?: { type: "vehicle" | "route" | "dvir" | "expense"; id: string; i?: number } };

const query = (r: ReceiptRef, download = false) =>
  r.doc
    ? `/api/documents/view?type=${r.doc.type}&id=${encodeURIComponent(r.doc.id)}${r.doc.i !== undefined ? `&i=${r.doc.i}` : ""}${download ? "&download=1" : ""}`
    : `/api/receipts/view?${r.id ? `id=${encodeURIComponent(r.id)}` : `path=${encodeURIComponent(r.path ?? "")}&mime=${encodeURIComponent(r.mime ?? "")}`}${download ? "&download=1" : ""}`;

/** Busca a URL assinada (válida por 60 min) do comprovante. */
export async function fetchReceiptUrl(r: ReceiptRef, download = false) {
  const res = await fetch(query(r, download));
  if (!res.ok) throw new Error("unavailable");
  return ((await res.json()) as { url: string }).url;
}

/** Visualizador de comprovante: imagem inline ou PDF embutido, com abrir e baixar. */
export function ReceiptViewer({ receipt, title, onClose }: { receipt: ReceiptRef; title: string; onClose: () => void }) {
  const t = useTranslations("receipts");
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const isPdf = receipt.mime === "application/pdf" || receipt.name?.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    let alive = true;
    fetchReceiptUrl(receipt)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [receipt]);

  const download = async () => {
    const u = await fetchReceiptUrl(receipt, true).catch(() => null);
    if (u) window.location.href = u;
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94svh] gap-3 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{title}</DialogTitle>
          <DialogDescription className="truncate">{receipt.name ?? t("receipt")}</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-64 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
          {failed ? (
            <p className="p-6 text-sm text-muted-foreground">{t("viewError")}</p>
          ) : !url ? (
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          ) : isPdf ? (
            <iframe src={url} title={receipt.name ?? "PDF"} className="h-[70svh] w-full" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada e temporária do Storage: não passa pelo otimizador
            <img src={url} alt={receipt.name ?? t("receipt")} className="max-h-[70svh] w-auto object-contain" />
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {url && (
            <Button variant="outline" asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> {t("openNewTab")}
              </a>
            </Button>
          )}
          <Button onClick={download} disabled={failed}>
            <Download /> {t("download")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
