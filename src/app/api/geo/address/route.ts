import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { formatUsLocation } from "@/lib/geo/photon";
import type { LocationValue } from "@/lib/geo/types";

const TIMEOUT_MS = 6000;
const title = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** ZIP sozinho → centro do ZIP (Zippopotam.us, gratuito e sem chave). */
async function byZip(zip: string): Promise<LocationValue[]> {
  const res = await fetch(`https://api.zippopotam.us/us/${zip}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return [];
  const data = (await res.json()) as { places?: { "place name": string; "state abbreviation": string; latitude: string; longitude: string }[] };
  return (data.places ?? []).slice(0, 3).map((p) => ({
    label: formatUsLocation(p["place name"], p["state abbreviation"], zip),
    detail: `ZIP ${zip}`,
    city: p["place name"],
    state: p["state abbreviation"],
    postcode: zip,
    lat: Number(p.latitude),
    lon: Number(p.longitude),
  }));
}

/**
 * Endereço com número e rua → geocodificador oficial do US Census (gratuito, sem chave).
 * Cobre endereços americanos com número de casa, que faltam no OpenStreetMap/Photon.
 */
async function byAddress(q: string): Promise<LocationValue[]> {
  const url = `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(q)}&benchmark=Public_AR_Current&format=json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return [];
  type Match = { matchedAddress: string; coordinates: { x: number; y: number }; addressComponents: { city: string; state: string; zip: string } };
  const data = (await res.json()) as { result?: { addressMatches?: Match[] } };
  return (data.result?.addressMatches ?? []).slice(0, 5).map((m) => {
    const city = title(m.addressComponents.city);
    const street = title(m.matchedAddress.split(",")[0] ?? "");
    return {
      label: formatUsLocation(city, m.addressComponents.state, m.addressComponents.zip),
      detail: street || null,
      city,
      state: m.addressComponents.state,
      postcode: m.addressComponents.zip || null,
      lat: m.coordinates.y,
      lon: m.coordinates.x,
    };
  });
}

/**
 * GET ?q= → reserva do autocomplete para o que o Photon não acha:
 * só o ZIP ("80239") ou endereço com número ("4741 N Airport Way, Denver, CO 80239").
 * Sem cidade/estado no texto, o Census não resolve a rua; usa o ZIP do fim, se houver.
 */
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 200);
  try {
    if (/^\d{5}$/.test(q)) return NextResponse.json(await byZip(q));
    if (/^\d+\s+\S/.test(q)) {
      const found = await byAddress(q);
      if (found.length) return NextResponse.json(found);
      const zip = q.match(/\b(\d{5})(?:-\d{4})?\s*$/)?.[1];
      return NextResponse.json(zip ? await byZip(zip) : []);
    }
    return NextResponse.json([]);
  } catch {
    return NextResponse.json([]);
  }
}
