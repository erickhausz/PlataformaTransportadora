import "server-only";
import { db } from "@/lib/db";
import { num } from "@/lib/format";
import type { CompanyParams } from "@/lib/calc/route-viability";

export async function getCompanyParams(companyId: string) {
  const c = await db.company.findUniqueOrThrow({ where: { id: companyId } });
  const params: CompanyParams & {
    avgMilesPerDay: number;
    defaultDispatchPct: number;
    defaultFactoringPct: number;
  } = {
    fixedCostAllocation: c.fixedCostAllocation,
    operatingDaysPerMonth: c.operatingDaysPerMonth,
    expectedMilesPerMonth: c.expectedMilesPerMonth,
    greenMarginPct: num(c.greenMarginPct),
    yellowMarginPct: num(c.yellowMarginPct),
    avgMilesPerDay: c.avgMilesPerDay,
    defaultDispatchPct: num(c.defaultDispatchPct),
    defaultFactoringPct: num(c.defaultFactoringPct),
  };
  return params;
}

