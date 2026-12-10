"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlarmClock, ArrowDown, Camera, CheckCircle2, FileText, Loader2, MapPin, Navigation, Paperclip, PackageCheck, PackageOpen, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { DETENTION_FREE_MINUTES, dwellFor, formatDuration } from "@/lib/detention";
import { recordRouteEvent } from "@/server/actions/driver";
import type { DriverContext } from "@/server/driver/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getPosition, uploadDriverFile } from "./client-utils";

type Route = NonNullable<DriverContext["route"]>;
const EVENTS = ["PICKUP_CHECK_IN", "PICKUP_CHECK_OUT", "DELIVERY_CHECK_IN", "DELIVERY_CHECK_OUT"] as const;

/** Relógio que avança a cada 30 s para os cronômetros de espera. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

function mapsUrl(coords: { lat: number; lon: number } | null, label: string) {
  return coords ? `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lon}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(label)}`;
}

export function ActiveRouteTab({ route }: { route: DriverContext["route"] }) {
  const t = useTranslations("driverApp.route");
  if (!route) {
    return (
      <Card className="mt-6">
        <CardContent className="grid justify-items-center gap-2 py-10 text-center">
          <PackageOpen className="size-10 text-muted-foreground" />
          <p className="font-medium">{t("none")}</p>
          <p className="max-w-xs text-sm text-muted-foreground">{t("noneHint")}</p>
        </CardContent>
      </Card>
    );
  }
  return <RouteDetail route={route} />;
}

function RouteDetail({ route }: { route: Route }) {
  const t = useTranslations("driverApp.route");
  const tAll = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const now = useNow();
  const [pending, start] = useTransition();
  const [busyEvent, setBusyEvent] = useState<string | null>(null);

  const done = new Map(route.events.map((e) => [e.type, e.at]));
  const nextEvent = EVENTS.find((e) => !done.has(e));
  const time = (iso: string) => new Intl.DateTimeFormat(locale === "pt" ? "pt-BR" : "en-US", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short", timeZone: undefined }).format(new Date(iso));

  const press = (type: (typeof EVENTS)[number]) =>
    start(async () => {
      setBusyEvent(type);
      const pos = await getPosition();
      const res = await recordRouteEvent({ routeId: route.id, type, lat: pos?.lat ?? null, lon: pos?.lon ?? null, accuracy: pos?.accuracy ?? null });
      setBusyEvent(null);
      if (res.ok) {
        toast.success(pos ? t("recorded") : t("recordedNoGps"));
        router.refresh();
      } else toast.error(tAll(res.error as never));
    });

  const stops = (["PICKUP", "DELIVERY"] as const).map((s) => ({ stop: s, dwell: dwellFor(route.events, s, new Date(now)) }));

  const eventButton = (type: (typeof EVENTS)[number]) => {
    const at = done.get(type);
    const isNext = type === nextEvent;
    const isIn = type.endsWith("CHECK_IN");
    return (
      <button
        key={type}
        type="button"
        disabled={!!at || !isNext || pending}
        onClick={() => press(type)}
        className={cn(
          "flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-colors active:scale-[0.99]",
          at && "border-status-good/40 bg-status-good/10",
          !at && isNext && "border-primary bg-primary text-primary-foreground shadow-md",
          !at && !isNext && "border-dashed opacity-50",
        )}
      >
        {busyEvent === type ? (
          <Loader2 className="size-6 shrink-0 animate-spin" />
        ) : at ? (
          <CheckCircle2 className="size-6 shrink-0 text-status-good" />
        ) : isIn ? (
          <MapPin className="size-6 shrink-0" />
        ) : (
          <ArrowDown className="size-6 shrink-0 -rotate-90" />
        )}
        <span className="flex-1">
          <span className="block text-base leading-tight font-semibold">{t(`events.${type}`)}</span>
          {at && <span className="text-xs text-muted-foreground">{time(at)}</span>}
        </span>
      </button>
    );
  };

  return (
    <div className="grid gap-3">
      <Card className="gap-2 py-4">
        <CardContent className="grid gap-2 px-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{route.customer ?? t("load")}</p>
              <p className="text-xs text-muted-foreground">
                {route.loadNumber ? `#${route.loadNumber} · ` : ""}
                {route.pickupDate ?? ""}
              </p>
            </div>
            <Badge variant={route.status === "IN_TRANSIT" ? "default" : "secondary"}>{tAll(`enums.routeStatus.${route.status}` as never)}</Badge>
          </div>
          <ol className="grid gap-1.5 text-sm">
            <li className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full bg-blue-600" />
              <span className="flex-1">{route.origin}</span>
              <a href={mapsUrl(route.originCoords, route.origin)} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-primary" aria-label={t("navigate")}>
                <Navigation className="size-4" />
              </a>
            </li>
            {route.stops.map((s, i) => (
              <li key={i} className="flex items-center gap-2 pl-0.5 text-muted-foreground">
                <span className="size-2 shrink-0 rounded-full bg-violet-600" /> {s.label}
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full bg-green-600" />
              <span className="flex-1">{route.destination}</span>
              <a href={mapsUrl(route.destinationCoords, route.destination)} target="_blank" rel="noopener noreferrer" className="rounded-md p-1.5 text-primary" aria-label={t("navigate")}>
                <Navigation className="size-4" />
              </a>
            </li>
          </ol>
        </CardContent>
      </Card>

      {/* Esperas: cronômetro e aviso de detention depois de 2 h */}
      {stops
        .filter((s) => s.dwell)
        .map(({ stop, dwell }) => (
          <div
            key={stop}
            className={cn(
              "flex items-center gap-3 rounded-xl border px-4 py-3",
              dwell!.eligible ? "border-status-critical/50 bg-status-critical/10" : "border-status-warning/50 bg-status-warning/10",
            )}
          >
            {dwell!.eligible ? <TriangleAlert className="size-6 shrink-0 text-status-critical" /> : <AlarmClock className="size-6 shrink-0 text-status-warning" />}
            <div className="flex-1 text-sm">
              <p className="font-semibold">
                {t(stop === "PICKUP" ? "waitPickup" : "waitDelivery")}: {formatDuration(dwell!.minutes)}
                {dwell!.open && ` · ${t("running")}`}
              </p>
              <p className="text-xs text-muted-foreground">{dwell!.eligible ? t("detentionEligible") : t("freeTime", { minutes: DETENTION_FREE_MINUTES - dwell!.minutes })}</p>
            </div>
          </div>
        ))}

      <section className="grid gap-2">
        <h2 className="px-1 text-sm font-semibold text-muted-foreground">{t("checkpoints")}</h2>
        {EVENTS.map(eventButton)}
        <p className="px-1 text-xs text-muted-foreground">{t("gpsHint")}</p>
      </section>

      <section className="grid gap-2">
        <h2 className="px-1 text-sm font-semibold text-muted-foreground">{t("documents")}</h2>
        <div className="grid grid-cols-2 gap-2">
          <DocUpload routeId={route.id} kind="bol" icon={PackageOpen} />
          <DocUpload routeId={route.id} kind="pod" icon={PackageCheck} />
        </div>
        {route.documents.length > 0 && (
          <ul className="grid gap-1.5">
            {route.documents.map((d) => (
              <li key={d.id}>
                <a href={`/api/driver/documents/${d.id}?kind=route`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
                  <FileText className="size-4 text-primary" />
                  <Badge variant="outline">{d.kind}</Badge>
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="text-xs text-muted-foreground">{time(d.createdAt)}</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** Botão de foto/arquivo do BOL (coleta) ou POD assinado (entrega). */
function DocUpload({ routeId, kind, icon: Icon }: { routeId: string; kind: "bol" | "pod"; icon: typeof Camera }) {
  const t = useTranslations("driverApp.route");
  const tu = useTranslations("driverApp.upload");
  const router = useRouter();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const send = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    const res = await uploadDriverFile(kind, file, { routeId });
    setBusy(false);
    if (cameraRef.current) cameraRef.current.value = "";
    if (fileRef.current) fileRef.current.value = "";
    if (res.ok) {
      toast.success(t(kind === "bol" ? "bolSent" : "podSent"));
      router.refresh();
    } else toast.error(tu(res.error));
  };

  return (
    <div className="grid gap-1 rounded-2xl border bg-card p-2">
      <Button type="button" className="h-14 text-base" disabled={busy} onClick={() => cameraRef.current?.click()}>
        {busy ? <Loader2 className="animate-spin" /> : <Icon className="size-5" />} {t(kind === "bol" ? "bol" : "pod")}
      </Button>
      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}>
        <Paperclip /> {t("attachPdf")}
      </Button>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
    </div>
  );
}
