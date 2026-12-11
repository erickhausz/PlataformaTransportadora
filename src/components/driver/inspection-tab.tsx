"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Camera, CheckCircle2, Loader2, ShieldAlert, ShieldCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DVIR_ITEMS, type DvirItem } from "@/lib/dvir";
import { submitInspection } from "@/server/actions/driver";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { uploadDriverFile } from "./client-utils";
import { intlLocale } from "@/i18n/config";

type Mark = "OK" | "DEFECT";
type History = { id: string; kind: "PRE_TRIP" | "POST_TRIP"; hasDefects: boolean; resolved: boolean; truck: string | null; createdAt: string };

/** DVIR em 30 segundos: OK ou Defeito por item; defeito exige observação e foto. */
export function InspectionTab({ truck, trailer, history }: { truck: string | null; trailer: string | null; history: History[] }) {
  const t = useTranslations("driverApp.dvir");
  const tu = useTranslations("driverApp.upload");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [kind, setKind] = useState<"PRE_TRIP" | "POST_TRIP">(() => (new Date().getHours() < 14 ? "PRE_TRIP" : "POST_TRIP"));
  const [marks, setMarks] = useState<Partial<Record<DvirItem, Mark>>>({});
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pending, start] = useTransition();
  const cameraRef = useRef<HTMLInputElement>(null);

  const defects = DVIR_ITEMS.filter((k) => marks[k] === "DEFECT");
  const complete = DVIR_ITEMS.every((k) => marks[k]);
  const ready = complete && (defects.length === 0 || (notes.trim().length > 2 && photos.length > 0));

  const addPhoto = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    const res = await uploadDriverFile("dvir", file);
    setUploading(false);
    if (cameraRef.current) cameraRef.current.value = "";
    if (res.ok && res.path) setPhotos((p) => [...p, res.path!]);
    else toast.error(tu(res.ok ? "upload_failed" : res.error));
  };

  const submit = () =>
    start(async () => {
      const res = await submitInspection({ kind, items: marks as Record<DvirItem, Mark>, notes: notes.trim() || null, photoPaths: photos });
      if (res.ok) {
        toast.success(defects.length ? t("sentWithDefects") : t("sentOk"));
        setMarks({});
        setNotes("");
        setPhotos([]);
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  if (!truck) return <p className="mt-6 rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{tAll("driverApp.noTruck")}</p>;

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(["PRE_TRIP", "POST_TRIP"] as const).map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={cn("h-10 rounded-lg text-sm font-semibold", kind === k ? "bg-background shadow-sm" : "text-muted-foreground")}>
            {t(`kind.${k}`)}
          </button>
        ))}
      </div>
      <p className="px-1 text-xs text-muted-foreground">
        {t("vehicle", { truck })}
        {trailer && ` · ${t("trailer", { trailer })}`}
      </p>

      <div className="grid gap-2">
        {DVIR_ITEMS.map((item) => (
          <div key={item} className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded-xl border bg-card py-2 pr-2 pl-3">
            <span className="text-sm font-medium">{t(`items.${item}`)}</span>
            <button
              type="button"
              onClick={() => setMarks((m) => ({ ...m, [item]: "OK" }))}
              aria-pressed={marks[item] === "OK"}
              className={cn("h-12 w-[72px] rounded-lg border-2 text-sm font-bold", marks[item] === "OK" ? "border-status-good bg-status-good text-white" : "border-status-good/40 text-status-good-ink")}
            >
              OK
            </button>
            <button
              type="button"
              onClick={() => setMarks((m) => ({ ...m, [item]: "DEFECT" }))}
              aria-pressed={marks[item] === "DEFECT"}
              className={cn(
                "h-12 w-[72px] rounded-lg border-2 text-xs font-bold",
                marks[item] === "DEFECT" ? "border-status-critical bg-status-critical text-white" : "border-status-critical/40 text-status-critical",
              )}
            >
              {t("defect")}
            </button>
          </div>
        ))}
      </div>

      {defects.length > 0 && (
        <Card className="gap-2 border-status-critical/50 py-3">
          <CardContent className="grid gap-2 px-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-status-critical">
              <ShieldAlert className="size-4" /> {t("defectTitle")}
            </p>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder={t("notesPlaceholder")} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" disabled={uploading} onClick={() => cameraRef.current?.click()}>
                {uploading ? <Loader2 className="animate-spin" /> : <Camera />} {t("addPhoto")}
              </Button>
              {photos.map((p, i) => (
                <span key={p} className="flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs">
                  {t("photoN", { n: i + 1 })}
                  <button type="button" onClick={() => setPhotos((list) => list.filter((x) => x !== p))} aria-label={t("removePhoto")}>
                    <X className="size-3" />
                  </button>
                </span>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("proofHint")}</p>
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addPhoto(e.target.files?.[0])} />
          </CardContent>
        </Card>
      )}

      <Button className="h-14 text-base" disabled={!ready || pending} onClick={submit}>
        {pending ? <Loader2 className="animate-spin" /> : defects.length ? <ShieldAlert /> : <ShieldCheck />}
        {defects.length ? t("submitDefects", { count: defects.length }) : t("submit")}
      </Button>

      {history.length > 0 && (
        <section className="grid gap-1.5">
          <h2 className="px-1 text-sm font-semibold text-muted-foreground">{t("history")}</h2>
          {history.map((h) => (
            <div key={h.id} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
              {h.hasDefects ? <ShieldAlert className="size-4 text-status-critical" /> : <CheckCircle2 className="size-4 text-status-good" />}
              <span className="flex-1">
                {t(`kind.${h.kind}`)}
                {h.truck && ` · ${h.truck}`}
              </span>
              <span className="text-xs text-muted-foreground">
                {h.hasDefects && (h.resolved ? `${t("resolved")} · ` : `${t("openDefect")} · `)}
                {new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(h.createdAt))}
              </span>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
