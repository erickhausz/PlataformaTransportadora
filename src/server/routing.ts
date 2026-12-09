import "server-only";
import { METERS_TO_MILES, type GeoPoint, type RouteLeg } from "@/lib/geo/types";

/**
 * Distância rodoviária entre dois pontos.
 * - Com OPENROUTESERVICE_API_KEY: ORS perfil driving-hgv (rota para caminhão pesado: respeita
 *   restrições de peso/altura e evita vias proibidas).
 * - Sem chave, ou se o ORS falhar: OSRM público (perfil carro, gratuito e sem cadastro).
 */

const TIMEOUT_MS = 12_000;
const MAX_POINTS = 800;
const cache = new Map<string, { at: number; leg: RouteLeg }>();
const CACHE_TTL = 1000 * 60 * 60 * 6;

const key = (a: GeoPoint, b: GeoPoint) => [a.lat, a.lon, b.lat, b.lon].map((n) => n.toFixed(4)).join(",");

/** Reduz o traçado para no máximo MAX_POINTS mantendo início e fim (o mapa não precisa de mais). */
function simplify(coords: [number, number][]): [number, number][] {
  const latLon = coords.map(([lon, lat]) => [lat, lon] as [number, number]);
  if (latLon.length <= MAX_POINTS) return latLon;
  const step = latLon.length / MAX_POINTS;
  const out: [number, number][] = [];
  for (let i = 0; i < MAX_POINTS; i++) out.push(latLon[Math.floor(i * step)]);
  out.push(latLon[latLon.length - 1]);
  return out;
}

function toLeg(meters: number, seconds: number, coords: [number, number][], provider: RouteLeg["provider"]): RouteLeg {
  return {
    miles: Math.round(meters * METERS_TO_MILES * 10) / 10,
    hours: Math.round((seconds / 3600) * 100) / 100,
    geometry: simplify(coords),
    provider,
  };
}

async function viaOrs(a: GeoPoint, b: GeoPoint, apiKey: string): Promise<RouteLeg> {
  const res = await fetch("https://api.openrouteservice.org/v2/directions/driving-hgv/geojson", {
    method: "POST",
    headers: { Authorization: apiKey, "Content-Type": "application/json", Accept: "application/geo+json" },
    body: JSON.stringify({ coordinates: [[a.lon, a.lat], [b.lon, b.lat]], units: "m" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`ORS ${res.status}`);
  const data = await res.json();
  const f = data.features?.[0];
  if (!f) throw new Error("ORS: no route");
  return toLeg(f.properties.summary.distance, f.properties.summary.duration, f.geometry.coordinates, "ors-hgv");
}

async function viaOsrm(a: GeoPoint, b: GeoPoint): Promise<RouteLeg> {
  const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
  const res = await fetch(url, {
    headers: { "User-Agent": "CSLDeliveries/1.0 (route analyzer)" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  const data = await res.json();
  const r = data.routes?.[0];
  if (data.code !== "Ok" || !r) throw new Error(`OSRM: ${data.code ?? "no route"}`);
  return toLeg(r.distance, r.duration, r.geometry.coordinates, "osrm");
}

export async function routeDistance(a: GeoPoint, b: GeoPoint): Promise<RouteLeg> {
  const k = key(a, b);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.leg;

  const orsKey = process.env.OPENROUTESERVICE_API_KEY;
  let leg: RouteLeg;
  if (orsKey) {
    try {
      leg = await viaOrs(a, b, orsKey);
    } catch (e) {
      console.warn("[routing] ORS falhou, usando OSRM:", (e as Error).message);
      leg = await viaOsrm(a, b);
    }
  } else {
    leg = await viaOsrm(a, b);
  }

  // Cache simples em memória (por instância): evita refazer a mesma rota a cada ajuste de formulário
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(k, { at: Date.now(), leg });
  return leg;
}
