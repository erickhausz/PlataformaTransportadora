"use client";

import { useEffect, useState } from "react";
import type { GeoPoint, RouteLeg } from "@/lib/geo/types";

async function fetchLeg(from: GeoPoint, to: GeoPoint, signal: AbortSignal): Promise<RouteLeg> {
  const res = await fetch("/api/route-distance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from: { lat: from.lat, lon: from.lon }, to: { lat: to.lat, lon: to.lon } }),
    signal,
  });
  if (!res.ok) throw new Error(`route-distance ${res.status}`);
  return res.json();
}

const coordKey = (p?: GeoPoint | null) => (p ? `${p.lat.toFixed(5)},${p.lon.toFixed(5)}` : null);
const pairKey = (a?: GeoPoint | null, b?: GeoPoint | null) => (a && b ? `${coordKey(a)}>${coordKey(b)}` : null);

/** Soma trechos consecutivos num único trecho "carregado" (milhas, horas e traçado contínuo). */
function combine(legs: RouteLeg[]): RouteLeg | null {
  if (legs.length === 0) return null;
  return {
    miles: Math.round(legs.reduce((s, l) => s + l.miles, 0) * 10) / 10,
    hours: Math.round(legs.reduce((s, l) => s + l.hours, 0) * 100) / 100,
    geometry: legs.flatMap((l) => l.geometry),
    provider: legs[0].provider,
  };
}

/**
 * Calcula os trechos da viagem:
 * - deadhead: posição atual → coleta (só quando a posição atual foi informada);
 * - loaded: coleta → paradas intermediárias → entrega (soma de cada par consecutivo);
 * - returnEmpty: entrega → ponto de retorno (só quando a volta vazia foi pedida).
 * Cada par fica em cache: incluir/remover uma parada só busca os trechos novos,
 * e o estado de "carregando" é derivado (trecho pedido ainda sem resultado no cache).
 */
export function useRouteLegs(
  current: GeoPoint | null,
  pickup: GeoPoint | null,
  delivery: GeoPoint | null,
  stops: GeoPoint[] = [],
  returnTo: GeoPoint | null = null,
) {
  const [cache, setCache] = useState<Record<string, RouteLeg | "error">>({});

  const dhKey = pairKey(current, pickup);
  const loadedPoints = pickup && delivery ? [pickup, ...stops, delivery] : [];
  const loadedPairs = loadedPoints.slice(1).map((p, i) => [pairKey(loadedPoints[i], p)!, loadedPoints[i], p] as const);
  const rtKey = pairKey(delivery, returnTo);
  const signature = [dhKey, rtKey, ...loadedPairs.map((p) => p[0])].join("|");

  useEffect(() => {
    const controller = new AbortController();
    const jobs: (readonly [string, GeoPoint, GeoPoint])[] = [];
    if (dhKey && !(dhKey in cache)) jobs.push([dhKey, current!, pickup!]);
    if (rtKey && !(rtKey in cache)) jobs.push([rtKey, delivery!, returnTo!]);
    for (const pair of loadedPairs) if (!(pair[0] in cache)) jobs.push(pair);

    for (const [key, a, b] of jobs) {
      fetchLeg(a, b, controller.signal)
        .then((leg) => setCache((c) => ({ ...c, [key]: leg })))
        .catch(() => {
          if (!controller.signal.aborted) setCache((c) => ({ ...c, [key]: "error" }));
        });
    }
    return () => controller.abort();
    // A assinatura das chaves representa todos os pontos; o cache só cresce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  const dh = dhKey ? cache[dhKey] : undefined;
  const rt = rtKey ? cache[rtKey] : undefined;
  const loadedResults = loadedPairs.map(([key]) => cache[key]);
  const loadedLegs = loadedResults.every((r) => r && r !== "error") ? (loadedResults as RouteLeg[]) : [];

  return {
    deadhead: dh && dh !== "error" ? dh : null,
    loaded: combine(loadedLegs),
    returnEmpty: rt && rt !== "error" ? rt : null,
    loadedLegs,
    loading: (!!dhKey && dh === undefined) || (!!rtKey && rt === undefined) || loadedResults.some((r) => r === undefined),
    error: dh === "error" || rt === "error" || loadedResults.some((r) => r === "error"),
  };
}
