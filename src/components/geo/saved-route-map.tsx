"use client";

import { useTranslations } from "next-intl";
import { MapPinOff } from "lucide-react";
import type { GeoPoint } from "@/lib/geo/types";
import { Card, CardContent } from "@/components/ui/card";
import { RouteMapCard } from "./route-map-card";
import { useRouteLegs } from "./use-route-legs";

type Point = (GeoPoint & { label: string }) | null;

/** Mapa de uma carga salva: redesenha os trechos a partir das coordenadas gravadas. */
export function SavedRouteMap({
  current,
  pickup,
  delivery,
  stops = [],
}: {
  current: Point;
  pickup: Point;
  delivery: Point;
  stops?: (GeoPoint & { label: string })[];
}) {
  const t = useTranslations("geo");
  const legs = useRouteLegs(current, pickup, delivery, stops);

  if (!pickup || !delivery) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
          <MapPinOff className="size-5 shrink-0" />
          {t("noMapData")}
        </CardContent>
      </Card>
    );
  }

  return (
    <RouteMapCard
      map={{ current, pickup, delivery, stops, deadheadPath: legs.deadhead?.geometry ?? null, loadedPath: legs.loaded?.geometry ?? null }}
      deadhead={legs.deadhead}
      loaded={legs.loaded}
      loading={legs.loading}
      error={legs.error}
      provider={legs.loaded?.provider ?? null}
    />
  );
}
