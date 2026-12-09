"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, Eye, FileText, Loader2, Paperclip, Sparkles, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ReceiptViewer, type ReceiptRef } from "./receipt-viewer";

export type UploadedReceipt = { path: string; name: string; mime: string };
export type ScanResult = {
  vendor: string | null;
  date: string | null;
  totalAmount: number | null;
  category: string;
  isFuel: boolean;
  state: string | null;
  gallons: number | null;
  pricePerGallon: number | null;
  summary: string | null;
  confidence: number | null;
};

const MAX_BYTES = 10 * 1024 * 1024;
// Acima disso o arquivo vai direto ao Storage (a Vercel limita o corpo da requisição a ~4,5 MB)
const DIRECT_UPLOAD_BYTES = 4 * 1024 * 1024;

type UploadResponse = ({ error?: string; scan: ScanResult | null; scanEnabled: boolean; scanError: string | null } & UploadedReceipt) | null;

const mimeOf = (file: File) => file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "");

async function sendSmall(file: File) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("scan", "1");
  const res = await fetch("/api/receipts/upload", { method: "POST", body: fd });
  return { ok: res.ok, body: (await res.json().catch(() => null)) as UploadResponse };
}

/** Arquivo grande: URL assinada → PUT direto no Supabase → servidor lê com IA a partir do bucket. */
async function sendLarge(file: File) {
  const mime = mimeOf(file);
  const post = (body: object) =>
    fetch("/api/receipts/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const signRes = await post({ action: "sign", mime, size: file.size });
  const sign = (await signRes.json().catch(() => null)) as { path?: string; signedUrl?: string; error?: string } | null;
  if (!signRes.ok || !sign?.path || !sign.signedUrl) return { ok: false, body: { error: sign?.error ?? "upload_failed" } as UploadResponse };
  const put = await fetch(sign.signedUrl, { method: "PUT", headers: { "Content-Type": mime, "x-upsert": "false" }, body: file });
  if (!put.ok) return { ok: false, body: { error: "upload_failed" } as UploadResponse };
  const res = await post({ action: "process", path: sign.path, mime, name: file.name, scan: true, transactionId: null });
  return { ok: res.ok, body: (await res.json().catch(() => null)) as UploadResponse };
}
const ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf";

/**
 * Anexo do comprovante: arrastar e soltar, tirar foto (câmera nativa no celular) ou escolher
 * arquivo. Sobe para /api/receipts/upload, que também lê o recibo com IA quando configurada.
 */
export function ReceiptDropzone({
  receipt,
  onUploaded,
  onClear,
}: {
  receipt: UploadedReceipt | null;
  onUploaded: (file: UploadedReceipt, scan: ScanResult | null, info: { scanEnabled: boolean; scanError: string | null }) => void;
  onClear: () => void;
}) {
  const t = useTranslations("receipts");
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      toast.error(t("tooLarge"));
      return;
    }
    setBusy(true);
    try {
      const { ok, body } = file.size > DIRECT_UPLOAD_BYTES ? await sendLarge(file) : await sendSmall(file);
      if (!ok || !body?.path) {
        const code = body?.error ?? "upload_failed";
        toast.error(t(`errors.${["too_large", "bad_type", "storage_not_configured"].includes(code) ? code : "upload_failed"}` as never));
        return;
      }
      onUploaded({ path: body.path, name: body.name, mime: body.mime }, body.scan, { scanEnabled: body.scanEnabled, scanError: body.scanError });
    } catch {
      toast.error(t("errors.upload_failed"));
    } finally {
      setBusy(false);
      if (cameraRef.current) cameraRef.current.value = "";
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const viewRef: ReceiptRef | null = receipt ? { path: receipt.path, mime: receipt.mime, name: receipt.name } : null;

  if (busy) {
    return (
      <div className="flex items-center justify-center gap-3 rounded-xl border-2 border-dashed border-primary/50 bg-primary/5 px-4 py-6 text-sm font-medium">
        <Loader2 className="size-5 animate-spin text-primary" />
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-4 text-primary" /> {t("reading")}
        </span>
      </div>
    );
  }

  if (receipt) {
    const isPdf = receipt.mime === "application/pdf";
    return (
      <div className="flex items-center gap-3 rounded-xl border bg-muted/30 px-3 py-2.5">
        {isPdf ? <FileText className="size-5 shrink-0 text-primary" /> : <Paperclip className="size-5 shrink-0 text-primary" />}
        <span className="min-w-0 flex-1 truncate text-sm">{receipt.name}</span>
        <Button type="button" size="sm" variant="ghost" onClick={() => setViewing(true)}>
          <Eye /> {t("view")}
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" onClick={onClear} aria-label={t("remove")}>
          <X />
        </Button>
        {viewing && viewRef && (
          <ReceiptViewer receipt={viewRef} title={t("receipt")} onClose={() => setViewing(false)} />
        )}
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        upload(e.dataTransfer.files?.[0]);
      }}
      className={cn(
        "grid gap-3 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors",
        dragging ? "border-primary bg-primary/10" : "border-muted-foreground/25 bg-muted/20",
      )}
    >
      <p className="flex items-center justify-center gap-2 text-sm font-medium">
        <Upload className="size-4 text-muted-foreground" /> {t("dropHere")}
      </p>
      <div className="flex flex-col justify-center gap-2 sm:flex-row">
        {/* capture abre direto a câmera traseira no celular */}
        <Button type="button" onClick={() => cameraRef.current?.click()}>
          <Camera /> {t("takePhoto")}
        </Button>
        <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
          <Paperclip /> {t("attachFile")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("dropHint")}</p>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      <input ref={fileRef} type="file" accept={`image/*,application/pdf,${ACCEPT}`} className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  );
}
