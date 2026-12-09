"use client";

// Módulo carregado só no navegador (next/dynamic com ssr: false): o Leaflet acessa window ao ser importado.
import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from "react-leaflet";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import type { GeoPoint } from "@/lib/geo/types";

// No Next os assets do Leaflet viram URLs com hash; sem isso o ícone padrão aparece quebrado.
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon.src,
  iconRetinaUrl: markerIcon2x.src,
  shadowUrl: markerShadow.src,
});

export const ROUTE_COLORS = { deadhead: "#f59e0b", loaded: "#2563eb", current: "#64748b", pickup: "#2563eb", delivery: "#16a34a", stop: "#7c3aed" };

/** Pin em SVG com a letra do ponto: distingue Atual / Coleta / Entrega sem depender só da cor. */
function pin(color: string, letter: string) {
  return L.divIcon({
    className: "",
    iconSize: [30, 40],
    iconAnchor: [15, 38],
    tooltipAnchor: [0, -34],
    html: `<svg width="30" height="40" viewBox="0 0 30 40" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))">
      <path d="M15 1C7.3 1 1 7.2 1 14.9 1 25.3 15 39 15 39s14-13.7 14-24.1C29 7.2 22.7 1 15 1z" fill="${color}" stroke="#fff" stroke-width="2"/>
      <text x="15" y="19.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#fff">${letter}</text>
    </svg>`,
  });
}
const ICONS = {
  current: pin(ROUTE_COLORS.current, "T"),
  pickup: pin(ROUTE_COLORS.pickup, "P"),
  delivery: pin(ROUTE_COLORS.delivery, "D"),
};
const stopIcons = new Map<number, L.DivIcon>();
const stopIcon = (n: number) => {
  if (!stopIcons.has(n)) stopIcons.set(n, pin(ROUTE_COLORS.stop, String(n)));
  return stopIcons.get(n)!;
};

export interface RouteMapProps {
  current?: (GeoPoint & { label: string }) | null;
  pickup?: (GeoPoint & { label: string }) | null;
  delivery?: (GeoPoint & { label: string }) | null;
  /** Paradas intermediárias entre coleta e entrega, em ordem */
  stops?: (GeoPoint & { label: string })[];
  deadheadPath?: [number, number][] | null;
  loadedPath?: [number, number][] | null;
  labels: { current: string; pickup: string; delivery: string; stop: (n: number) => string };
  className?: string;
}

/** Reenquadra o mapa sempre que pontos ou traçados mudam. */
function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const signature = points.map((p) => p.join(",")).join("|");
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) map.setView(points[0], 9);
    else map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 11 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, signature]);
  return null;
}

// Centro geográfico dos EUA continental para o estado vazio
const US_CENTER: [number, number] = [39.5, -98.35];

export default function RouteMap({ current, pickup, delivery, stops = [], deadheadPath, loadedPath, labels, className }: RouteMapProps) {
  const markers = [
    current && { key: "current" as const, p: current, title: labels.current },
    pickup && { key: "pickup" as const, p: pickup, title: labels.pickup },
    delivery && { key: "delivery" as const, p: delivery, title: labels.delivery },
  ].filter(Boolean) as { key: keyof typeof ICONS; p: GeoPoint & { label: string }; title: string }[];

  const boundsPoints: [number, number][] = [
    ...markers.map((m) => [m.p.lat, m.p.lon] as [number, number]),
    ...stops.map((s) => [s.lat, s.lon] as [number, number]),
    ...(deadheadPath ?? []),
    ...(loadedPath ?? []),
  ];

  return (
    <MapContainer center={US_CENTER} zoom={4} scrollWheelZoom={false} className={className} style={{ height: "100%", width: "100%" }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {deadheadPath && deadheadPath.length > 1 && (
        <Polyline positions={deadheadPath} pathOptions={{ color: ROUTE_COLORS.deadhead, weight: 4, dashArray: "8, 8", opacity: 0.95 }} />
      )}
      {loadedPath && loadedPath.length > 1 && (
        <Polyline positions={loadedPath} pathOptions={{ color: ROUTE_COLORS.loaded, weight: 4, opacity: 0.9 }} />
      )}
      {markers.map((m) => (
        <Marker key={m.key} position={[m.p.lat, m.p.lon]} icon={ICONS[m.key]}>
          <Tooltip direction="top">
            <strong>{m.title}</strong>
            <br />
            {m.p.label}
          </Tooltip>
        </Marker>
      ))}
      {stops.map((s, i) => (
        <Marker key={`stop-${i}-${s.lat},${s.lon}`} position={[s.lat, s.lon]} icon={stopIcon(i + 1)}>
          <Tooltip direction="top">
            <strong>{labels.stop(i + 1)}</strong>
            <br />
            {s.label}
          </Tooltip>
        </Marker>
      ))}
      <FitBounds points={boundsPoints} />
    </MapContainer>
  );
}
