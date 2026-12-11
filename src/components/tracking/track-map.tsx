"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { GeoPoint } from "@/lib/geo/types";
import { Skeleton } from "@/components/ui/skeleton";

const RouteMap = dynamic(() => import("@/components/geo/RouteMap"), { ssr: false, loading: () => <Skeleton className="h-full w-full rounded-none" /> });

type P = GeoPoint & { label: string };

/**
 * Mapa da página pública: rota planejada (linha entre coleta, paradas e entrega) e o último
 * ponto de GPS enviado pelo motorista. Sem chamar o roteador (a API dele exige login).
 */
export function TrackMap({ pickup, delivery, stops, truck, labels }: { pickup: P | null; delivery: P | null; stops: P[]; truck: P | null; labels: { truck: string; pickup: string; delivery: string; stop: string } }) {
  const path = [pickup, ...stops, delivery].filter((p): p is P => !!p).map((p) => [p.lat, p.lon] as [number, number]);
  return (
    <div className="h-72 overflow-hidden rounded-xl border sm:h-96">
      <RouteMap
        current={truck}
        pickup={pickup}
        delivery={delivery}
        stops={stops}
        loadedPath={path.length > 1 ? path : null}
        deadheadPath={null}
        labels={{ current: labels.truck, pickup: labels.pickup, delivery: labels.delivery, stop: (n) => `${labels.stop} ${n}` }}
        className="h-full w-full"
      />
    </div>
  );
}

/** Data/hora no fuso de quem abre o link (o broker pode estar em qualquer fuso dos EUA). */
export function LocalTime({ iso }: { iso: string }) {
  // O servidor não sabe o fuso do navegador: formata só depois de montar no cliente
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- formatação depende do fuso do navegador
    setText(new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)));
  }, [iso]);
  return <time dateTime={iso}>{text ?? "…"}</time>;
}
