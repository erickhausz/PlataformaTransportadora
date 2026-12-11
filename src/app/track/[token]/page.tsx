import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CheckCircle2, Circle, Download, MapPin, Phone, Mail, ShieldCheck, Truck } from "lucide-react";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { isGeoPoint } from "@/lib/geo/types";
import { signedDocumentUrl } from "@/server/receipts/storage";
import { LocalTime, TrackMap } from "@/components/tracking/track-map";

// Link compartilhado com o broker: nunca indexar e sempre os dados do momento
export const metadata: Metadata = { title: "Load Tracking", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const DONE_STATUSES = new Set(["DELIVERED", "INVOICED", "PAID"]);

/**
 * Página pública de rastreio (sem login), sempre em inglês, padrão do mercado americano.
 * Mostra só o que o broker precisa: carga, trajeto, linha do tempo e posição. Nada de
 * valores, custos ou pagamento do motorista. Entregue, a posição some (privacidade da frota).
 */
export default async function TrackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Sempre em inglês. Tradutor sem tipagem de chaves: o conjunto de mensagens passou do limite
  // de união que o TypeScript consegue representar nesta chamada.
  const tEn = (await getTranslations({ locale: "en" })) as unknown as (key: string, values?: Record<string, string>) => string;
  const t = (key: string, values?: Record<string, string>) => tEn(`track.${key}`, values);
  const route = /^[\w-]{20,40}$/.test(token)
    ? await db.route.findUnique({
        where: { trackingToken: token },
        include: {
          company: { select: { name: true, mcNumber: true, usdotNumber: true, phone: true, billingEmail: true, logoPath: true, logoMime: true } },
          events: { orderBy: { at: "asc" }, select: { type: true, at: true } },
          podSignature: { select: { id: true } },
        },
      })
    : null;

  if (!route || !route.trackingEnabled) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background p-6">
        <div className="max-w-sm rounded-xl border bg-card p-8 text-center shadow-xs">
          <ShieldCheck className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h1 className="text-lg font-semibold">{t("unavailableTitle")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("unavailableBody")}</p>
        </div>
      </main>
    );
  }

  const c = route.company;
  const logoUrl = c.logoPath && c.logoMime?.startsWith("image/") ? await signedDocumentUrl(c.logoPath, 3600).catch(() => null) : null;
  const at = (type: string) => route.events.find((e) => e.type === type)?.at ?? null;
  const delivered = DONE_STATUSES.has(route.status) || !!route.podSignature;
  const cancelled = route.status === "CANCELLED";
  const dispatched = !["DRAFT", "PLANNED"].includes(route.status);

  const steps = [
    { key: "dispatched", done: dispatched, at: route.approvedAt },
    // Etapa seguinte concluída implica a anterior (ex.: escritório pôs em trânsito sem check-in no app)
    { key: "atPickup", done: !!at("PICKUP_CHECK_IN") || !!at("PICKUP_CHECK_OUT") || route.status === "IN_TRANSIT" || delivered, at: at("PICKUP_CHECK_IN") },
    { key: "inTransit", done: !!at("PICKUP_CHECK_OUT") || route.status === "IN_TRANSIT" || delivered, at: at("PICKUP_CHECK_OUT") ?? route.inTransitAt },
    { key: "atDelivery", done: !!at("DELIVERY_CHECK_IN") || delivered, at: at("DELIVERY_CHECK_IN") },
    { key: "delivered", done: delivered, at: at("DELIVERY_CHECK_OUT") ?? route.deliveryDate },
  ] as const;
  const current = cancelled ? "cancelled" : delivered ? "delivered" : ([...steps].reverse().find((s) => s.done)?.key ?? "scheduled");

  const point = (coords: unknown, label: string) => (isGeoPoint(coords) ? { lat: coords.lat, lon: coords.lon, label } : null);
  const origin = route.originLabel ?? `${route.originCity}, ${route.originState.trim()}`;
  const destination = route.destinationLabel ?? `${route.destCity}, ${route.destState.trim()}`;
  const stops = (Array.isArray(route.stops) ? route.stops : []).flatMap((s) => (isGeoPoint(s) ? [{ lat: s.lat, lon: s.lon, label: String((s as { label?: unknown }).label ?? "") }] : []));
  // Posição do caminhão só enquanto a carga está em andamento
  const truck = !delivered && !cancelled ? point(route.lastKnownLocation, t("lastPosition")) : null;

  return (
    <main className="min-h-svh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-4 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- logo da transportadora (URL assinada ou arquivo da marca) */}
          <img src={logoUrl ?? "/brand/csl-logo.png"} alt={c.name} className="h-12 w-auto max-w-40 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{c.name}</p>
            <p className="text-xs text-muted-foreground">{[c.mcNumber && `MC ${c.mcNumber}`, c.usdotNumber && `USDOT ${c.usdotNumber}`].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="grid gap-0.5 text-xs text-muted-foreground">
            {c.phone && (
              <a href={`tel:${c.phone}`} className="flex items-center gap-1 hover:text-foreground">
                <Phone className="size-3" /> {c.phone}
              </a>
            )}
            {c.billingEmail && (
              <a href={`mailto:${c.billingEmail}`} className="flex items-center gap-1 hover:text-foreground">
                <Mail className="size-3" /> {c.billingEmail}
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-3xl gap-4 px-4 py-6">
        <section className="rounded-xl border bg-card p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="kpi-label">{t("loadNumber")}</p>
              <p className="text-xl font-bold tabular-nums">{route.loadNumber ?? route.id.slice(-8).toUpperCase()}</p>
            </div>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-sm font-semibold",
                cancelled ? "bg-rose-500/10 text-rose-700" : delivered ? "bg-emerald-500/10 text-emerald-700" : "bg-blue-500/10 text-blue-700",
              )}
            >
              {t(`status.${current}`)}
            </span>
          </div>
          <ol className="mt-4 grid gap-2 text-sm">
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-blue-600" />
              <span>
                <span className="kpi-label mr-2 text-[10px]">{t("pickup")}</span>
                {origin}
                {route.pickupAppointment && <span className="block text-xs text-muted-foreground">{route.pickupAppointment}</span>}
              </span>
            </li>
            {stops.map((s, i) => (
              <li key={i} className="flex items-start gap-2 text-muted-foreground">
                <MapPin className="mt-0.5 size-4 shrink-0 text-violet-600" />
                <span>
                  <span className="kpi-label mr-2 text-[10px]">
                    {t("stop")} {i + 1}
                  </span>
                  {s.label}
                </span>
              </li>
            ))}
            <li className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-green-600" />
              <span>
                <span className="kpi-label mr-2 text-[10px]">{t("delivery")}</span>
                {destination}
                {route.deliveryAppointment && <span className="block text-xs text-muted-foreground">{route.deliveryAppointment}</span>}
              </span>
            </li>
          </ol>
        </section>

        {!cancelled && (
          <section className="rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="kpi-label mb-4">{t("timeline")}</h2>
            <ol className="grid gap-0">
              {steps.map((s, i) => (
                <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < steps.length - 1 && <span className={cn("absolute top-6 left-[11px] h-full w-0.5", s.done && steps[i + 1].done ? "bg-emerald-500" : "bg-border")} aria-hidden />}
                  {s.done ? <CheckCircle2 className="relative z-10 size-6 shrink-0 fill-emerald-500 text-white" /> : <Circle className="relative z-10 size-6 shrink-0 text-muted-foreground/40" />}
                  <div className="pt-0.5">
                    <p className={cn("text-sm font-medium", !s.done && "text-muted-foreground")}>{t(`steps.${s.key}`)}</p>
                    {s.done && (
                      <p className="text-xs text-muted-foreground">{s.at ? <LocalTime iso={s.at.toISOString()} /> : t("confirmedByDispatch")}</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {delivered ? (
          <section className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <CheckCircle2 className="size-6 text-emerald-600" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t("completedTitle")}</p>
              <p className="text-sm text-muted-foreground">{t("completedBody")}</p>
            </div>
            {route.trackingShowPod && route.podSignature && (
              <a href={`/api/track/${token}/pod`} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
                <Download className="size-4" /> {t("downloadPod")}
              </a>
            )}
          </section>
        ) : (
          !cancelled && (
            <section className="grid gap-2">
              <TrackMap
                pickup={point(route.originCoords, origin)}
                delivery={point(route.destinationCoords, destination)}
                stops={stops}
                truck={truck}
                labels={{ truck: t("lastPosition"), pickup: t("pickup"), delivery: t("delivery"), stop: t("stop") }}
              />
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Truck className="size-3.5" />
                {route.lastLocationUpdatedAt && truck ? (
                  <>
                    {t("lastUpdate")} <LocalTime iso={route.lastLocationUpdatedAt.toISOString()} />
                  </>
                ) : (
                  t("noPosition")
                )}
              </p>
            </section>
          )
        )}

        <p className="text-center text-xs text-muted-foreground">{t("footer", { company: c.name })}</p>
      </div>
    </main>
  );
}
