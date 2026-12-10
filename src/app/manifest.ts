import type { MetadataRoute } from "next";

/**
 * PWA do motorista: instalável na tela inicial (iOS/Android), abre direto em /driver,
 * em tela cheia (standalone) e na vertical, para uso com uma mão na cabine.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/driver",
    name: "FleetProfit Driver · CSL Deliveries",
    short_name: "CSL Driver",
    description: "Driver app: active load, BOL/POD, detention check-in, receipts, DVIR and truck documents.",
    start_url: "/driver",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b1220",
    theme_color: "#16254b",
    icons: [
      { src: "/icons/driver-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/driver-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/driver-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/driver-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
