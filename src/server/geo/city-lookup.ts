import "server-only";
import cities from "@/data/us-cities.json";
import { formatUsLocation } from "@/lib/geo/photon";
import type { LocationValue } from "@/lib/geo/types";

// [nome, estado, lat, lon, população] — mesma base GeoNames do /api/geo/cities
type CityRow = [string, string, number, number, number];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^(saint|st\.?)\s/, "st ").trim();

/**
 * Cidade + estado → ponto do mapa, sem chamar serviço externo. Usado para transformar o
 * endereço lido do Rate Con em coleta/entrega da calculadora (o roteador calcula as milhas).
 */
export function lookupCity(city: string | null, state: string | null, extra: { zip?: string | null; detail?: string | null } = {}): LocationValue | null {
  if (!city || !state) return null;
  const name = norm(city);
  const st = state.toUpperCase();
  let best: CityRow | null = null;
  for (const row of cities as CityRow[]) {
    if (row[1] !== st) continue;
    const n = norm(row[0]);
    if (n === name && (!best || row[4] > best[4])) best = row;
  }
  if (!best) return null;
  return { label: formatUsLocation(best[0], st, extra.zip), detail: extra.detail ?? null, city: best[0], state: st, postcode: extra.zip ?? null, lat: best[2], lon: best[3] };
}
