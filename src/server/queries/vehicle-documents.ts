import "server-only";
import { db } from "@/lib/db";

export async function listVehicleDocuments(companyId: string, owner: { truckId?: string; trailerId?: string }) {
  const rows = await db.vehicleDocument.findMany({
    where: { companyId, active: true, ...(owner.truckId ? { truckId: owner.truckId } : { trailerId: owner.trailerId }) },
    orderBy: [{ type: "asc" }, { createdAt: "desc" }],
  });
  return rows.map((d) => ({
    id: d.id,
    type: d.type,
    name: d.name,
    mime: d.mime,
    expiresAt: d.expiresAt?.toISOString().slice(0, 10) ?? null,
    createdAt: d.createdAt.toISOString(),
  }));
}
