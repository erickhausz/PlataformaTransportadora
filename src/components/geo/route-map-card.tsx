"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { AlertTriangle, Loader2, Map as MapIcon } from "lucide-react";
import { formatDriveTime } from "@/lib/geo/types";
import { formatMiles } from "@/lib/format";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { RouteMapProps } from "./RouteMap";

// Leaflet lê window ao ser importado: o mapa nunca participa do render no servidor (build na Vercel).
const RouteMap = dynamic(() => import("./RouteMap"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

const COLORS = { deadhead: "#f59e0b", loaded: "#2563eb" };

export interface LegSummary {
  miles: number;
  hours: number;
}

export function RouteMapCard({
  map,
  deadhead,
  loaded,
  loading,
  error,
  provider,
}: {
  map: Omit<RouteMapProps, "labels">;
  deadhead?: LegSummary | null;
  loaded?: LegSummary | null;
  loading?: boolean;
  error?: boolean;
  provider?: string | null;
}) {
  const t = useTranslations("geo");
  const units = { h: t("hoursShort"), min: t("minutesShort") };
  const hasAnything = !!(map.current || map.pickup || map.delivery);

  return (
    <Card className="gap-3 overflow-hidden pb-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MapIcon className="size-4 text-muted-foreground" />
          {t("mapTitle")}
        </CardTitle>
        <CardDescription>
          {loading ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="size-3.5 animate-spin" /> {t("calculating")}
            </span>
          ) : error ? (
            <span className="flex items-center gap-1.5 text-status-critical">
              <AlertTriangle className="size-3.5" /> {t("routingError")}
            </span>
          ) : hasAnything ? (
            provider === "ors-hgv" ? t("providerOrs") : provider === "osrm" ? t("providerOsrm") : t("mapHint")
          ) : (
            t("mapHint")
          )}
        </CardDescription>
        {(deadhead || loaded) && (
          <CardAction className="grid gap-0.5 text-right text-xs">
            {deadhead && (
              <span className="flex items-center justify-end gap-1.5">
                <span className="w-4 border-t-2 border-dashed" style={{ borderColor: COLORS.deadhead }} />
                {t("deadhead")}: <strong className="tabular-nums">{formatMiles(deadhead.miles)}</strong> · {formatDriveTime(deadhead.hours, units)}
              </span>
            )}
            {loaded && (
              <span className="flex items-center justify-end gap-1.5">
                <span className="w-4 border-t-2" style={{ borderColor: COLORS.loaded }} />
                {t("loaded")}: <strong className="tabular-nums">{formatMiles(loaded.miles)}</strong> · {formatDriveTime(loaded.hours, units)}
              </span>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="h-72 px-0 sm:h-80">
        {/* isolate: os panes do Leaflet usam z-index alto e passariam por cima do header fixo */}
        <div className="relative isolate h-full">
          <RouteMap
            {...map}
            labels={{ current: t("current"), pickup: t("pickup"), delivery: t("delivery"), stop: (n) => t("stopN", { n }) }}
          />
        </div>
      </CardContent>
    </Card>
  );
}
