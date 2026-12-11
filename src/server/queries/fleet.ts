import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import { truckFixedMonthly } from "@/lib/calc/route-viability";
import type { Driver, Trailer, Truck } from "@/generated/prisma/client";

const isoDate = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// Decimal do Prisma não atravessa a fronteira servidor → cliente; tudo vira number aqui.

export function toTruckDTO(t: Truck) {
  const dto = {
    id: t.id,
    unitNumber: t.unitNumber,
    vin: t.vin,
    plate: t.plate,
    plateState: t.plateState,
    year: t.year,
    make: t.make,
    model: t.model,
    status: t.status,
    odometer: t.odometer,
    mpg: num(t.mpg),
    truckPaymentMonthly: num(t.truckPaymentMonthly),
    primaryInsuranceMonthly: num(t.primaryInsuranceMonthly),
    cargoInsuranceMonthly: num(t.cargoInsuranceMonthly),
    eldMonthly: num(t.eldMonthly),
    irpMonthly: num(t.irpMonthly),
    ucrMonthly: num(t.ucrMonthly),
    hvut2290Monthly: num(t.hvut2290Monthly),
    otherFixedMonthly: num(t.otherFixedMonthly),
    maintenanceReservePerMile: num(t.maintenanceReservePerMile),
    annualInspectionExpiresAt: isoDate(t.annualInspectionExpiresAt),
    irpExpiresAt: isoDate(t.irpExpiresAt),
    insuranceExpiresAt: isoDate(t.insuranceExpiresAt),
    iftaDecalExpiresAt: isoDate(t.iftaDecalExpiresAt),
    notes: t.notes,
  };
  return { ...dto, fixedMonthly: truckFixedMonthly(dto) };
}
export type TruckDTO = ReturnType<typeof toTruckDTO>;

export function toTrailerDTO(t: Trailer) {
  return {
    id: t.id,
    unitNumber: t.unitNumber,
    type: t.type,
    vin: t.vin,
    plate: t.plate,
    plateState: t.plateState,
    year: t.year,
    make: t.make,
    lengthFt: t.lengthFt,
    status: t.status,
    monthlyPayment: num(t.monthlyPayment),
    reeferGallonsPerHour: t.reeferGallonsPerHour === null ? null : num(t.reeferGallonsPerHour),
    annualInspectionExpiresAt: isoDate(t.annualInspectionExpiresAt),
    irpExpiresAt: isoDate(t.irpExpiresAt),
    insuranceExpiresAt: isoDate(t.insuranceExpiresAt),
    notes: t.notes,
  };
}
export type TrailerDTO = ReturnType<typeof toTrailerDTO>;


export function toDriverDTO(d: Driver & { defaultTruck?: { unitNumber: string } | null }) {
  return {
    id: d.id,
    firstName: d.firstName,
    lastName: d.lastName,
    name: `${d.firstName} ${d.lastName}`,
    email: d.email,
    phone: d.phone,
    type: d.type,
    cdlNumber: d.cdlNumber,
    cdlState: d.cdlState,
    cdlExpiresAt: isoDate(d.cdlExpiresAt),
    medicalExpiresAt: isoDate(d.medicalExpiresAt),
    clearinghouseExpiresAt: isoDate(d.clearinghouseExpiresAt),
    hiredAt: isoDate(d.hiredAt),
    active: d.active,
    defaultTruckId: d.defaultTruckId,
    defaultTruckUnit: d.defaultTruck?.unitNumber ?? null,
    payModel: d.payModel,
    payPerLoadedMile: d.payPerLoadedMile === null ? null : num(d.payPerLoadedMile),
    payPerEmptyMile: d.payPerEmptyMile === null ? null : num(d.payPerEmptyMile),
    payPercentOfGross: d.payPercentOfGross === null ? null : num(d.payPercentOfGross),
    payFlatAmount: d.payFlatAmount === null ? null : num(d.payFlatAmount),
    notes: d.notes,
  };
}
export type DriverDTO = ReturnType<typeof toDriverDTO>;

export async function listTrucks(companyId: string, opts: { activeOnly?: boolean } = {}) {
  const rows = await db.truck.findMany({
    where: { companyId, ...(opts.activeOnly ? { status: { in: ["ACTIVE", "IN_SHOP"] } } : {}) },
    orderBy: { unitNumber: "asc" },
  });
  return rows.map(toTruckDTO);
}

export async function listTrailers(companyId: string, opts: { activeOnly?: boolean } = {}) {
  const rows = await db.trailer.findMany({
    where: { companyId, ...(opts.activeOnly ? { status: { in: ["ACTIVE", "IN_SHOP"] } } : {}) },
    orderBy: { unitNumber: "asc" },
  });
  return rows.map(toTrailerDTO);
}

export async function listDrivers(companyId: string, opts: { activeOnly?: boolean } = {}) {
  const rows = await db.driver.findMany({
    where: { companyId, ...(opts.activeOnly ? { active: true } : {}) },
    include: { defaultTruck: { select: { unitNumber: true } } },
    orderBy: [{ active: "desc" }, { firstName: "asc" }],
  });
  return rows.map(toDriverDTO);
}
