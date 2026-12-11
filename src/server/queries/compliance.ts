import "server-only";
import { db } from "@/lib/db";
import {
  DRIVER_EXPIRY_FIELDS,
  TRAILER_EXPIRY_FIELDS,
  TRUCK_EXPIRY_FIELDS,
  complianceLevel,
  daysUntil,
  type ComplianceLevel,
  type ExpiryField,
} from "@/lib/compliance";
import type { VehicleDocumentType } from "@/generated/prisma/enums";

export type EntityKind = "driver" | "truck" | "trailer";

export type ComplianceItem = {
  kind: EntityKind;
  id: string;
  label: string; // "Truck 101", "John Smith"
  field: ExpiryField;
  expiresAt: string | null; // YYYY-MM-DD
  days: number | null;
  level: ComplianceLevel;
};

// Documento do porta-luvas com validade conta como a data do campo correspondente
const DOC_FIELD: Partial<Record<VehicleDocumentType, ExpiryField>> = {
  ANNUAL_INSPECTION: "annualInspectionExpiresAt",
  CAB_CARD: "irpExpiresAt",
  INSURANCE: "insuranceExpiresAt",
  IFTA_LICENSE: "iftaDecalExpiresAt",
};

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const later = (a: Date | null, b: Date | null) => (!a ? b : !b ? a : a > b ? a : b);

/**
 * Todos os vencimentos de motoristas ativos, caminhões e trailers em operação.
 * Para veículos, vale a data mais nova entre o cadastro e os documentos do porta-luvas
 * (subir a apólice renovada com validade já tira o alerta).
 */
export async function listComplianceItems(companyId: string, now = new Date()): Promise<ComplianceItem[]> {
  const [drivers, trucks, trailers, docs] = await Promise.all([
    db.driver.findMany({ where: { companyId, active: true } }),
    db.truck.findMany({ where: { companyId, status: { in: ["ACTIVE", "IN_SHOP"] } } }),
    db.trailer.findMany({ where: { companyId, status: { in: ["ACTIVE", "IN_SHOP"] } } }),
    db.vehicleDocument.findMany({ where: { companyId, active: true, expiresAt: { not: null } }, select: { truckId: true, trailerId: true, type: true, expiresAt: true } }),
  ]);

  const fromDocs = new Map<string, Date>();
  for (const d of docs) {
    const field = DOC_FIELD[d.type];
    const owner = d.truckId ?? d.trailerId;
    if (!field || !owner || !d.expiresAt) continue;
    const key = `${owner}|${field}`;
    fromDocs.set(key, later(fromDocs.get(key) ?? null, d.expiresAt)!);
  }

  const item = (kind: EntityKind, id: string, label: string, field: ExpiryField, date: Date | null): ComplianceItem => ({
    kind,
    id,
    label,
    field,
    expiresAt: iso(date),
    days: date ? daysUntil(date, now) : null,
    level: complianceLevel(date, now),
  });

  return [
    ...drivers.flatMap((d) => DRIVER_EXPIRY_FIELDS.map((f) => item("driver", d.id, `${d.firstName} ${d.lastName}`, f, d[f]))),
    ...trucks.flatMap((t) => TRUCK_EXPIRY_FIELDS.map((f) => item("truck", t.id, t.unitNumber, f, later(t[f], fromDocs.get(`${t.id}|${f}`) ?? null)))),
    ...trailers.flatMap((t) => TRAILER_EXPIRY_FIELDS.map((f) => item("trailer", t.id, t.unitNumber, f, later(t[f], fromDocs.get(`${t.id}|${f}`) ?? null)))),
  ];
}

/** Só o que pede ação: vencidos e vencendo em até 30 dias, do mais urgente ao menos urgente. */
export async function listComplianceAlerts(companyId: string) {
  const items = await listComplianceItems(companyId);
  return items.filter((i) => i.level === "CRITICAL" || i.level === "WARNING").sort((a, b) => (a.days ?? 0) - (b.days ?? 0));
}
