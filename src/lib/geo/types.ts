/** Coordenada no formato usado pelo Photon/OSM: lat e lon em graus decimais. */
export interface GeoPoint {
  lat: number;
  lon: number;
}

/** Local escolhido no autocomplete: texto formatado + coordenadas. */
export interface LocationValue extends GeoPoint {
  /** Ex.: "Dallas, TX (75201)" */
  label: string;
  /** Linha secundária opcional (rua, nome do terminal) */
  detail?: string | null;
  city: string;
  state: string;
  postcode?: string | null;
}

/** Resposta do /api/route-distance. */
export interface RouteLeg {
  miles: number;
  hours: number;
  /** Traçado em [lat, lon] já reduzido para desenhar no mapa */
  geometry: [number, number][];
  provider: "ors-hgv" | "osrm";
}

export const METERS_TO_MILES = 0.000621371;

export function formatDriveTime(hours: number, units: { h: string; min: string } = { h: "h", min: "min" }) {
  const total = Math.round(hours * 60);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h} ${units.h} ${String(m).padStart(2, "0")} ${units.min}` : `${m} ${units.min}`;
}

export function isGeoPoint(v: unknown): v is GeoPoint {
  return (
    typeof v === "object" &&
    v !== null &&
    typeof (v as GeoPoint).lat === "number" &&
    typeof (v as GeoPoint).lon === "number" &&
    Math.abs((v as GeoPoint).lat) <= 90 &&
    Math.abs((v as GeoPoint).lon) <= 180
  );
}
