import type { LocationValue } from "./types";
import { stateCode } from "./us-states";

/**
 * Autocomplete pela API pública do Photon (komoot, dados OpenStreetMap).
 * Chamado direto do navegador: o Photon libera CORS e assim cada usuário consome a
 * própria cota, sem concentrar requisições no nosso servidor.
 */
const PHOTON_URL = "https://photon.komoot.io/api/";
// EUA continental: prioriza resultados americanos já na busca
const US_BBOX = "-125.0,24.0,-66.9,49.5";

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
  };
}

/** "Dallas, TX (75201)" — cidade, sigla do estado e CEP quando houver. */
export function formatUsLocation(city: string, state: string, postcode?: string | null) {
  const zip = postcode?.split(/[;,]/)[0]?.trim();
  return `${city}, ${state}${zip ? ` (${zip})` : ""}`;
}

export function photonToLocation(f: PhotonFeature): LocationValue | null {
  const p = f.properties;
  if (p.countrycode?.toUpperCase() !== "US") return null;
  const state = stateCode(p.state);
  if (!state) return null;

  const isPlace = p.type === "city" || p.type === "town" || p.type === "village" || p.osm_key === "place";
  const city = isPlace ? p.name : (p.city ?? p.county ?? p.name);
  if (!city) return null;

  // Para endereços e locais (porto, armazém), a linha secundária mostra rua/nome
  const street = [p.housenumber, p.street].filter(Boolean).join(" ");
  const detail = isPlace ? null : [p.name !== city ? p.name : null, street || null].filter(Boolean).join(" · ") || null;

  const [lon, lat] = f.geometry.coordinates;
  return { label: formatUsLocation(city, state, p.postcode), detail, city, state, postcode: p.postcode ?? null, lat, lon };
}

export async function searchPhoton(query: string, signal?: AbortSignal): Promise<LocationValue[]> {
  const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=5&lang=en&bbox=${US_BBOX}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const seen = new Set<string>();
  return (data.features ?? [])
    .map(photonToLocation)
    .filter((l): l is LocationValue => {
      if (!l) return false;
      const key = `${l.label}|${l.detail ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
