import { formatPct, formatRate, formatUsd } from "@/lib/format";
import type { DriverDTO } from "@/server/queries/fleet";

/** Resumo curto da remuneração, ex.: "$0.65/mi · $0.50/mi empty" ou "28% of gross". */
export function payLabel(
  d: Pick<DriverDTO, "payModel" | "payPerLoadedMile" | "payPerEmptyMile" | "payPercentOfGross" | "payFlatAmount">,
  units: { perMile: string; perDay: string },
) {
  switch (d.payModel) {
    case "PER_MILE": {
      const loaded = `${formatRate(d.payPerLoadedMile)}${units.perMile}`;
      return d.payPerEmptyMile !== null && d.payPerEmptyMile !== d.payPerLoadedMile
        ? `${loaded} · DH ${formatRate(d.payPerEmptyMile)}${units.perMile}`
        : loaded;
    }
    case "PERCENT_OF_GROSS":
      return formatPct(d.payPercentOfGross);
    case "FLAT_PER_DAY":
      return `${formatUsd(d.payFlatAmount)}${units.perDay}`;
    case "FLAT_PER_TRIP":
      return formatUsd(d.payFlatAmount);
  }
}
