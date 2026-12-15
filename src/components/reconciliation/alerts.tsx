"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlarmClock, CheckCircle2, ExternalLink, Image as ImageIcon, Loader2, MapPin, ShieldAlert, Wrench } from "lucide-react";
import { formatDuration } from "@/lib/detention";
import { resolveInspection, sendDefectToShop } from "@/server/actions/driver-admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ReceiptViewer } from "@/components/finance/receipt-viewer";
import { intlLocale } from "@/i18n/config";

type DetentionItem = {
  routeId: string;
  loadNumber: string | null;
  customer: string | null;
  lane: string;
  driver: string | null;
  truck: string;
  detentionBilled: boolean;
  stops: { stop: "PICKUP" | "DELIVERY"; start: string; end: string | null; minutes: number; billableMinutes: number; open: boolean; lat: number | null; lon: number | null }[];
};

/** Cargas com espera acima de 2 h: prova (horário + GPS) para cobrar detention do broker. */
export function DetentionList({ items }: { items: DetentionItem[] }) {
  const t = useTranslations("reconciliation.detention");
  const locale = useLocale();
  const fmt = (iso: string) => new Intl.DateTimeFormat(intlLocale(locale), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  if (items.length === 0) return <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {items.map((r) => (
        <Card key={r.routeId} className="gap-2 py-4">
          <CardContent className="grid gap-2 px-4">
            <div className="flex flex-wrap items-center gap-2">
              <AlarmClock className="size-4 text-status-critical" />
              <span className="font-semibold">{r.customer ?? "—"}</span>
              {r.loadNumber && <Badge variant="outline">#{r.loadNumber}</Badge>}
              <Badge variant={r.detentionBilled ? "secondary" : "destructive"}>{r.detentionBilled ? t("billed") : t("eligible")}</Badge>
              <Button variant="ghost" size="sm" className="ml-auto" asChild>
                <Link href={`/routes/${r.routeId}`}>
                  <ExternalLink /> {t("openLoad")}
                </Link>
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              {r.lane} · {r.driver ?? "—"} · {r.truck}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {r.stops.map((s) => (
                <div key={s.stop} className="rounded-lg border border-status-critical/40 bg-status-critical/5 px-3 py-2 text-sm">
                  <p className="font-semibold">
                    {t(s.stop === "PICKUP" ? "pickup" : "delivery")}: {formatDuration(s.minutes)}
                    <span className="font-normal text-status-critical"> · {t("billable", { time: formatDuration(s.billableMinutes) })}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {fmt(s.start)} → {s.end ? fmt(s.end) : t("stillThere")}
                  </p>
                  {s.lat !== null && s.lon !== null && (
                    <a href={`https://www.google.com/maps?q=${s.lat},${s.lon}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      <MapPin className="size-3" /> {t("gpsProof")}
                    </a>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

type Defect = { id: string; kind: string; driver: string; truckId: string | null; truck: string | null; trailer: string | null; defects: string[]; notes: string | null; photos: number; odometer: number | null; createdAt: string; inShopAt: string | null };

/** Defeitos do DVIR em aberto: alerta crítico de manutenção até alguém registrar a solução. */
export function DefectList({ items, canWrite }: { items: Defect[]; canWrite: boolean }) {
  const t = useTranslations("reconciliation.dvir");
  const ti = useTranslations("driverApp.dvir");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ id: string; i: number } | null>(null);
  if (items.length === 0) return <p className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">{t("empty")}</p>;

  return (
    <div className="grid gap-3">
      {items.map((d) => (
        <Card key={d.id} className="gap-2 border-status-critical/50 py-4">
          <CardContent className="grid gap-2 px-4">
            <div className="flex flex-wrap items-center gap-2">
              <ShieldAlert className="size-5 text-status-critical" />
              <span className="font-semibold">
                {d.truck ? `${t("truck")} ${d.truck}` : "—"}
                {d.trailer && ` · ${t("trailer")} ${d.trailer}`}
              </span>
              <Badge variant="outline">{ti(`kind.${d.kind}` as never)}</Badge>
              <span className="text-xs text-muted-foreground">
                {d.driver} · {new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium", timeStyle: "short" }).format(new Date(d.createdAt))}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {d.defects.map((k) => (
                <Badge key={k} variant="destructive">
                  {ti(`items.${k}` as never)}
                </Badge>
              ))}
            </div>
            {d.notes && <p className="text-sm">“{d.notes}”</p>}
            {/* Ordem de serviço: aberto → na oficina → resolvido */}
            <ol className="flex flex-wrap items-center gap-1.5 text-xs">
              <li className="rounded-full bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-700 dark:text-rose-400">{t("stage.open")}</li>
              <li className="text-muted-foreground">→</li>
              <li className={d.inShopAt ? "rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>
                {d.inShopAt ? t("stage.inShopSince", { date: new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium" }).format(new Date(d.inShopAt)) }) : t("stage.inShop")}
              </li>
              <li className="text-muted-foreground">→</li>
              <li className="text-muted-foreground">{t("stage.resolved")}</li>
            </ol>
            <p className="text-xs text-muted-foreground">{t("resolveViaReceipt")}</p>
            <div className="flex flex-wrap items-center gap-2">
              {Array.from({ length: d.photos }, (_, i) => (
                <Button key={i} size="sm" variant="outline" onClick={() => setPhoto({ id: d.id, i })}>
                  <ImageIcon /> {ti("photoN", { n: i + 1 })}
                </Button>
              ))}
              {d.truckId && (
                <Button size="sm" variant="ghost" asChild>
                  <Link href={`/maintenance/${d.truckId}`}>
                    <Wrench /> {t("openMaintenance")}
                  </Link>
                </Button>
              )}
            </div>
            {canWrite && !d.inShopAt && d.truckId && (
              <Button
                size="sm"
                variant="outline"
                className="justify-self-start"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const res = await sendDefectToShop(d.id);
                    if (res.ok) {
                      toast.success(t("sentToShop"));
                      router.refresh();
                    } else toast.error(tAll(res.error as never));
                  })
                }
              >
                <Wrench /> {t("sendToShop")}
              </Button>
            )}
            {canWrite && (
              <div className="flex gap-2">
                <Input placeholder={t("resolvePlaceholder")} value={notes[d.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [d.id]: e.target.value }))} />
                <Button
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await resolveInspection(d.id, notes[d.id] ?? "");
                      if (res.ok) {
                        toast.success(t("resolved"));
                        router.refresh();
                      } else toast.error(tAll(res.error as never));
                    })
                  }
                >
                  {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} {t("resolve")}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
      {photo && <ReceiptViewer receipt={{ mime: "image/jpeg", name: "DVIR", doc: { type: "dvir", id: photo.id, i: photo.i } }} title="DVIR" onClose={() => setPhoto(null)} />}
    </div>
  );
}
