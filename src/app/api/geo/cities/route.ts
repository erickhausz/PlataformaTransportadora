import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import cities from "@/data/us-cities.json";
import { formatUsLocation } from "@/lib/geo/photon";
import type { LocationValue } from "@/lib/geo/types";

// [nome, estado, lat, lon, população] — base GeoNames embutida (ver scripts/build-us-cities.mjs)
type CityRow = [string, string, number, number, number];
const ROWS = cities as CityRow[];
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const INDEX = ROWS.map((r) => ({ row: r, name: norm(r[0]), state: r[1].toLowerCase() }));

/**
 * Busca de cidades na base local. É o fallback do autocomplete quando o Photon
 * não responde (rede corporativa bloqueando, instabilidade), para o campo nunca ficar sem opções.
 * Aceita "dallas", "dallas tx" e "dallas, tx".
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const raw = norm(request.nextUrl.searchParams.get("q") ?? "").trim();
  if (raw.length < 2) return NextResponse.json([]);

  const m = raw.match(/^(.*?)[,\s]+([a-z]{2})$/);
  const name = (m ? m[1] : raw).trim();
  const state = m?.[2];

  const scored: { row: CityRow; score: number }[] = [];
  for (const c of INDEX) {
    if (state && c.state !== state) continue;
    const score = c.name === name ? 3 : c.name.startsWith(name) ? 2 : c.name.includes(name) ? 1 : 0;
    if (score) scored.push({ row: c.row, score });
  }
  // Melhor casamento primeiro; empate decidido pela população
  scored.sort((a, b) => b.score - a.score || b.row[4] - a.row[4]);

  const result: LocationValue[] = scored.slice(0, 5).map(({ row: [city, st, lat, lon] }) => ({
    label: formatUsLocation(city, st),
    city,
    state: st,
    lat,
    lon,
  }));
  return NextResponse.json(result, { headers: { "Cache-Control": "private, max-age=3600" } });
}
