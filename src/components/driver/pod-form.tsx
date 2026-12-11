"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowLeft, Camera, CheckCircle2, Loader2, MapPin, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { compressImage, getPosition } from "./client-utils";
import { SignaturePad, type SignaturePadHandle } from "./signature-pad";

const OSD = ["OVER", "SHORT", "DAMAGED"] as const;

type Load = { id: string; customer: string | null; loadNumber: string | null; destination: string };

/**
 * Concluir entrega & gerar POD: o recebedor assina com o dedo, digita o nome e o motorista
 * marca OS&D (sobra, falta, avaria) com fotos. O servidor carimba data/hora e GPS e gera o PDF.
 */
export function PodForm({ load }: { load: Load }) {
  const t = useTranslations("driverApp.pod");
  const router = useRouter();
  const padRef = useRef<SignaturePadHandle>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [signed, setSigned] = useState(false);
  const [osd, setOsd] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<{ gps: boolean } | null>(null);

  const toggle = (k: string) => setOsd((list) => (list.includes(k) ? list.filter((x) => x !== k) : [...list, k]));
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    // Fotos menores: a assinatura e até 4 fotos precisam caber num único envio (~4 MB)
    const ready = await Promise.all(Array.from(files).slice(0, 4 - photos.length).map((f) => compressImage(f, 1400, 0.75)));
    setPhotos((p) => [...p, ...ready.filter((f) => f.type === "image/jpeg" || f.type === "image/png")].slice(0, 4));
    if (photoRef.current) photoRef.current.value = "";
  };

  const submit = async () => {
    if (name.trim().length < 2) return toast.error(t("needName"));
    if (!signed || padRef.current?.isEmpty()) return toast.error(t("needSignature"));
    if (osd.length && !notes.trim()) return toast.error(t("needNotes"));
    setBusy(true);
    const [blob, pos] = await Promise.all([padRef.current!.toBlob(), getPosition()]);
    if (!blob) {
      setBusy(false);
      return toast.error(t("errors.invalid"));
    }
    const fd = new FormData();
    fd.append("routeId", load.id);
    fd.append("receiverName", name.trim());
    fd.append("signature", new File([blob], "signature.png", { type: "image/png" }));
    fd.append("osdTypes", osd.join(","));
    fd.append("osdNotes", notes.trim());
    photos.forEach((p) => fd.append("photos", p));
    if (pos) {
      fd.append("lat", String(pos.lat));
      fd.append("lon", String(pos.lon));
      fd.append("accuracy", String(pos.accuracy));
    }
    try {
      const res = await fetch("/api/driver/pod", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(t(`errors.${body.error ?? "upload_failed"}` as never));
        setBusy(false);
        return;
      }
      toast.success(pos ? t("done") : t("doneNoGps"));
      setFinished({ gps: !!pos });
      router.refresh();
    } catch {
      toast.error(t("errors.upload_failed"));
      setBusy(false);
    }
  };

  // Confirmação em tela cheia: o motorista vê na hora que o POD foi registrado
  if (finished) {
    return (
      <div className="grid min-h-[60svh] content-center justify-items-center gap-4 text-center">
        <span className="flex size-24 items-center justify-center rounded-full bg-emerald-500/15">
          <CheckCircle2 className="size-14 text-emerald-600 dark:text-emerald-400" />
        </span>
        <div className="grid gap-1">
          <p className="text-2xl font-bold">{t("successTitle")}</p>
          <p className="max-w-xs text-sm text-muted-foreground">{finished.gps ? t("done") : t("doneNoGps")}</p>
          <p className="text-sm font-medium">{name.trim()}</p>
        </div>
        <Button className="w-full max-w-xs" onClick={() => router.push("/driver")}>
          {t("back")}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <Button variant="ghost" size="sm" asChild className="-ml-2 justify-self-start">
        <Link href="/driver">
          <ArrowLeft /> {t("back")}
        </Link>
      </Button>

      <Card className="gap-1 py-3">
        <CardContent className="px-4">
          <p className="text-lg font-semibold">{t("title")}</p>
          <p className="text-sm text-muted-foreground">
            {load.customer ?? ""}
            {load.loadNumber ? ` · #${load.loadNumber}` : ""}
          </p>
          <p className="flex items-center gap-1 text-sm">
            <MapPin className="size-3.5 text-green-600" /> {load.destination}
          </p>
        </CardContent>
      </Card>

      <section className="grid gap-2 rounded-2xl border bg-card p-3">
        <p className="text-sm text-muted-foreground">{t("handOver")}</p>
        <Label htmlFor="receiver">{t("receiverName")}</Label>
        <Input id="receiver" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" className="h-12 text-base" placeholder={t("receiverPlaceholder")} />
        <Label>{t("signature")}</Label>
        <SignaturePad ref={padRef} clearLabel={t("clear")} placeholder={t("signHere")} onChange={(e) => setSigned(!e)} />
      </section>

      <section className="grid gap-2 rounded-2xl border bg-card p-3">
        <p className="font-medium">{t("osdTitle")}</p>
        <p className="text-xs text-muted-foreground">{t("osdHint")}</p>
        <div className="grid grid-cols-3 gap-2">
          {OSD.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => toggle(k)}
              aria-pressed={osd.includes(k)}
              className={cn("h-12 rounded-xl border-2 text-sm font-semibold", osd.includes(k) ? "border-status-critical bg-status-critical/10 text-status-critical" : "border-border")}
            >
              {t(`osd.${k}`)}
            </button>
          ))}
        </div>
        {osd.length > 0 && (
          <>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notesPlaceholder")} rows={3} />
            <div className="flex flex-wrap gap-2">
              {photos.map((p, i) => (
                <span key={i} className="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs">
                  📷 {i + 1}
                  <button type="button" aria-label={t("removePhoto")} onClick={() => setPhotos((list) => list.filter((_, j) => j !== i))}>
                    <X className="size-3.5" />
                  </button>
                </span>
              ))}
              {photos.length < 4 && (
                <Button type="button" variant="outline" size="sm" onClick={() => photoRef.current?.click()}>
                  <Camera /> {t("addPhoto")}
                </Button>
              )}
            </div>
            <input ref={photoRef} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => addPhotos(e.target.files)} />
          </>
        )}
        {osd.length === 0 && <p className="text-sm text-status-good">✓ {t("clean")}</p>}
      </section>

      <Button className="h-14 text-base" disabled={busy} onClick={submit}>
        {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 className="size-5" />} {busy ? t("sending") : t("confirm")}
      </Button>
      <p className="px-1 text-xs text-muted-foreground">{t("legal")}</p>
    </div>
  );
}
