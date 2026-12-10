"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Eye, FileText, Loader2, Trash2, TriangleAlert, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { VEHICLE_DOC_TYPES } from "@/lib/dvir";
import { deleteVehicleDocument } from "@/server/actions/driver-admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field, FormSection } from "@/components/forms/field";
import { ReceiptViewer } from "@/components/finance/receipt-viewer";

type Doc = { id: string; type: string; name: string; mime: string; expiresAt: string | null; createdAt: string };

/** Porta-luvas digital no cadastro do caminhão/trailer: o motorista vê estes arquivos no app. */
export function VehicleDocuments({ owner, docs, canWrite }: { owner: { truckId?: string; trailerId?: string }; docs: Doc[]; canWrite: boolean }) {
  const t = useTranslations("vehicleDocs");
  const tAll = useTranslations();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<string>("CAB_CARD");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState<Doc | null>(null);
  const [pending, start] = useTransition();
  const today = new Date().toISOString().slice(0, 10);

  const upload = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("type", type);
    if (owner.truckId) fd.append("truckId", owner.truckId);
    if (owner.trailerId) fd.append("trailerId", owner.trailerId);
    if (expiresAt) fd.append("expiresAt", expiresAt);
    const res = await fetch("/api/documents/upload", { method: "POST", body: fd }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (res?.ok) {
      toast.success(t("uploaded"));
      setExpiresAt("");
      router.refresh();
    } else toast.error(tAll(`driverApp.upload.${body?.error ?? "upload_failed"}` as never));
  };

  return (
    <FormSection title={t("title")} description={t("subtitle")}>
      {canWrite && (
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_170px_auto]">
          <Field name="docType" label={t("type")}>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger id="docType" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VEHICLE_DOC_TYPES.map((d) => (
                  <SelectItem key={d} value={d}>
                    {t(`types.${d}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field name="docExpires" label={t("expiresAt")}>
            <Input id="docExpires" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
          </Field>
          <Button type="button" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? <Loader2 className="animate-spin" /> : <Upload />} {t("upload")}
          </Button>
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
        </div>
      )}
      {docs.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="grid gap-2">
          {docs.map((d) => {
            const expired = d.expiresAt !== null && d.expiresAt < today;
            return (
              <li key={d.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                <FileText className="size-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t(`types.${d.type}` as never)}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {d.name}
                    {d.expiresAt && (
                      <span className={cn(expired && "font-semibold text-status-critical")}>
                        {" "}
                        · {expired ? <TriangleAlert className="inline size-3" /> : null} {t(expired ? "expiredOn" : "expiresOn", { date: d.expiresAt })}
                      </span>
                    )}
                  </p>
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={() => setViewing(d)}>
                  <Eye /> {t("view")}
                </Button>
                {canWrite && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    aria-label={t("delete")}
                    onClick={() =>
                      confirm(t("deleteConfirm")) &&
                      start(async () => {
                        const res = await deleteVehicleDocument(d.id);
                        if (res.ok) router.refresh();
                        else toast.error(tAll(res.error as never));
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {viewing && <ReceiptViewer receipt={{ mime: viewing.mime, name: viewing.name, doc: { type: "vehicle", id: viewing.id } }} title={t(`types.${viewing.type}` as never)} onClose={() => setViewing(null)} />}
    </FormSection>
  );
}
