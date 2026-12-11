"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileUp, Loader2, Sparkles } from "lucide-react";
import type { LocationValue } from "@/lib/geo/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, NumberInput } from "@/components/forms/field";
import { LocationAutocomplete } from "@/components/geo/LocationAutocomplete";

type Stop = { address: string | null; city: string | null; state: string | null; zip: string | null; date: string | null; time: string | null };
type ScanResponse = {
  file: { path: string; name: string; mime: string };
  scan: {
    brokerName: string | null;
    loadNumber: string | null;
    grossRate: number | null;
    pickup: Stop;
    delivery: Stop;
    weightLbs: number | null;
    commodity: string | null;
    equipment: string | null;
    confidence: number | null;
  } | null;
  pickup: LocationValue | null;
  delivery: LocationValue | null;
  aiEnabled: boolean;
  scanError: boolean;
};

/** Dados revisados que a calculadora aplica no formulário. */
export type RateConApplied = {
  file: { path: string; name: string; mime: string };
  brokerName: string;
  loadNumber: string;
  grossRate: string;
  pickup: LocationValue | null;
  delivery: LocationValue | null;
  pickupDate: string;
  pickupAppointment: string;
  deliveryAppointment: string;
  weightLbs: string;
  commodity: string;
};

const appt = (s: Stop) => [s.date, s.time].filter(Boolean).join(" ");

/**
 * Botão "Importar Rate Confirmation": envia o PDF/foto, a IA lê os campos e o usuário
 * revisa antes de aplicar na calculadora (equipamento e motorista ficam no próprio formulário).
 */
export function RateConImport({ onApply }: { onApply: (data: RateConApplied) => void }) {
  const t = useTranslations("rateCon");
  const tc = useTranslations("common");
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<RateConApplied | null>(null);
  const [info, setInfo] = useState<{ ai: boolean; error: boolean; confidence: number | null; equipment: string | null }>({ ai: true, error: false, confidence: null, equipment: null });

  const upload = async (file?: File) => {
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await fetch("/api/rate-con/scan", { method: "POST", body: fd });
      const body = (await res.json().catch(() => ({}))) as Partial<ScanResponse> & { error?: string };
      if (!res.ok || !body.file) {
        toast.error(t(`errors.${body.error ?? "upload_failed"}` as never));
        return;
      }
      const s = body.scan;
      setInfo({ ai: !!body.aiEnabled, error: !!body.scanError, confidence: s?.confidence ?? null, equipment: s?.equipment ?? null });
      setForm({
        file: body.file,
        brokerName: s?.brokerName ?? "",
        loadNumber: s?.loadNumber ?? "",
        grossRate: s?.grossRate ? String(s.grossRate) : "",
        pickup: body.pickup ?? null,
        delivery: body.delivery ?? null,
        pickupDate: s?.pickup.date ?? "",
        pickupAppointment: s ? appt(s.pickup) : "",
        deliveryAppointment: s ? appt(s.delivery) : "",
        weightLbs: s?.weightLbs ? String(s.weightLbs) : "",
        commodity: s?.commodity ?? "",
      });
    } catch {
      toast.error(t("errors.upload_failed"));
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof RateConApplied>(k: K, v: RateConApplied[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <>
      <Button type="button" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <FileUp />}
        {busy ? t("reading") : t("button")}
      </Button>
      <input ref={inputRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />

      {form && (
        <Dialog open onOpenChange={(o) => !o && setForm(null)}>
          <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-primary" /> {t("reviewTitle")}
              </DialogTitle>
              <DialogDescription>
                {!info.ai ? t("noAi") : info.error ? t("aiFailed") : t("reviewHint")}
                {info.confidence !== null && info.confidence < 0.6 && ` ${t("lowConfidence")}`}
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 sm:grid-cols-3">
              <Field name="rc-broker" label={t("broker")}>
                <Input id="rc-broker" value={form.brokerName} onChange={(e) => set("brokerName", e.target.value)} />
              </Field>
              <Field name="rc-load" label={t("loadNumber")}>
                <Input id="rc-load" value={form.loadNumber} onChange={(e) => set("loadNumber", e.target.value)} />
              </Field>
              <Field name="rc-rate" label={t("grossRate")}>
                <NumberInput id="rc-rate" prefix="$" value={form.grossRate} onChange={(e) => set("grossRate", e.target.value)} />
              </Field>

              <Field name="rc-pickup" label={t("pickup")} hint={form.pickup ? undefined : t("pickLocation")} className="sm:col-span-2">
                <LocationAutocomplete id="rc-pickup" value={form.pickup} onChange={(v) => set("pickup", v)} markerClassName="text-blue-600" />
              </Field>
              <Field name="rc-pickupDate" label={t("pickupDate")}>
                <Input id="rc-pickupDate" type="date" value={form.pickupDate} onChange={(e) => set("pickupDate", e.target.value)} />
              </Field>
              <Field name="rc-pickupAppt" label={t("pickupAppointment")} className="sm:col-span-3">
                <Input id="rc-pickupAppt" value={form.pickupAppointment} onChange={(e) => set("pickupAppointment", e.target.value)} placeholder="2026-12-14 08:00-14:00" />
              </Field>

              <Field name="rc-delivery" label={t("delivery")} hint={form.delivery ? undefined : t("pickLocation")} className="sm:col-span-2">
                <LocationAutocomplete id="rc-delivery" value={form.delivery} onChange={(v) => set("delivery", v)} markerClassName="text-green-600" />
              </Field>
              <Field name="rc-deliveryAppt" label={t("deliveryAppointment")}>
                <Input id="rc-deliveryAppt" value={form.deliveryAppointment} onChange={(e) => set("deliveryAppointment", e.target.value)} />
              </Field>

              <Field name="rc-weight" label={t("weight")}>
                <NumberInput id="rc-weight" suffix="lbs" step="1" value={form.weightLbs} onChange={(e) => set("weightLbs", e.target.value)} />
              </Field>
              <Field name="rc-commodity" label={t("commodity")} hint={info.equipment ? t("equipmentRead", { equipment: info.equipment }) : undefined} className="sm:col-span-2">
                <Input id="rc-commodity" value={form.commodity} onChange={(e) => set("commodity", e.target.value)} />
              </Field>
            </div>
            <p className="text-xs text-muted-foreground">{t("nextStep")}</p>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setForm(null)}>
                {tc("cancel")}
              </Button>
              <Button
                onClick={() => {
                  onApply(form);
                  setForm(null);
                  toast.success(t("applied"));
                }}
              >
                {t("apply")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
