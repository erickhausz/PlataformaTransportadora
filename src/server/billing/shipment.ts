import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import type { BillingText } from "./text";

/** Dados da carga usados nos documentos (POD e fatura), já em texto. */
export async function loadShipment(companyId: string, routeId: string) {
  const r = await db.route.findFirst({
    where: { id: routeId, companyId },
    include: {
      customer: { select: { name: true, contactName: true, email: true, phone: true, paymentTermsDays: true } },
      truck: { select: { unitNumber: true } },
      trailer: { select: { unitNumber: true } },
      driver: { select: { firstName: true, lastName: true } },
      events: true,
    },
  });
  if (!r) return null;
  const stops = (Array.isArray(r.stops) ? (r.stops as { label?: string }[]) : []).map((s) => s.label ?? "").filter(Boolean);
  return {
    id: r.id,
    route: r,
    loadNumber: r.loadNumber,
    customerName: r.customer?.name ?? r.brokerName,
    customer: r.customer,
    origin: r.originLabel ?? `${r.originCity}, ${r.originState.trim()}`,
    destination: r.destinationLabel ?? `${r.destCity}, ${r.destState.trim()}`,
    stops,
    pickupDate: r.pickupDate,
    pickupAppointment: r.pickupAppointment,
    deliveryAppointment: r.deliveryAppointment,
    deliveryDate: r.deliveryDate,
    truck: r.truck.unitNumber,
    trailer: r.trailer?.unitNumber ?? null,
    driver: r.driver ? `${r.driver.firstName} ${r.driver.lastName}` : null,
    commodity: r.commodity,
    weightLbs: r.weightLbs,
    loadedMiles: num(r.loadedMiles),
    grossRate: num(r.grossRate),
    events: r.events,
  };
}

export type Shipment = NonNullable<Awaited<ReturnType<typeof loadShipment>>>;

/** Linhas do quadro "dados da carga", comuns ao POD e à fatura. */
export function shipmentRows(s: Shipment, t: BillingText, fmt: (d: Date | null) => string): [string, string | null][] {
  return [
    [t.loadNo, s.loadNumber],
    [t.broker, s.customerName],
    [t.pickup, [s.origin, s.pickupAppointment ?? (s.pickupDate ? fmt(s.pickupDate) : null)].filter(Boolean).join(" · ")],
    [t.delivery, [s.destination, s.deliveryAppointment].filter(Boolean).join(" · ")],
    [t.stops, s.stops.length ? s.stops.join("  ·  ") : null],
    [t.commodity, s.commodity],
    [t.weight, s.weightLbs ? `${s.weightLbs.toLocaleString("en-US")} lbs` : null],
    [t.miles, s.loadedMiles ? `${Math.round(s.loadedMiles).toLocaleString("en-US")} mi` : null],
    [t.truck, s.truck],
    [t.trailer, s.trailer],
    [t.driver, s.driver],
  ];
}
