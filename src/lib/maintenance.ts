/**
 * Regras de manutenção preventiva.
 *
 * Um plano vence pelo que acontecer primeiro: o intervalo em milhas ou o intervalo em dias.
 * "Vence em breve" quando faltam ≤ 10% do intervalo em milhas (mínimo 1.000 mi) ou ≤ 14 dias.
 */

export type PlanStatus = "OVERDUE" | "DUE_SOON" | "OK" | "NO_HISTORY";

export interface PlanInput {
  intervalMiles: number | null;
  intervalDays: number | null;
  lastDoneAt: string | null; // YYYY-MM-DD
  lastDoneOdometer: number | null;
}

export interface PlanState {
  status: PlanStatus;
  nextDueMiles: number | null;
  milesLeft: number | null;
  nextDueDate: string | null;
  daysLeft: number | null;
  /** Fração do intervalo já consumida (a maior entre milhas e dias); >1 = vencido */
  progress: number;
}

const DAY = 86_400_000;
const SOON_DAYS = 14;
const SOON_MILES_MIN = 1000;

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function planState(plan: PlanInput, estimatedOdometer: number | null, today: string): PlanState {
  const byMiles = plan.intervalMiles != null && plan.intervalMiles > 0 && plan.lastDoneOdometer != null && estimatedOdometer != null;
  const byDays = plan.intervalDays != null && plan.intervalDays > 0 && plan.lastDoneAt != null;

  if (!byMiles && !byDays) {
    return { status: "NO_HISTORY", nextDueMiles: null, milesLeft: null, nextDueDate: null, daysLeft: null, progress: 0 };
  }

  const nextDueMiles = byMiles ? plan.lastDoneOdometer! + plan.intervalMiles! : null;
  const milesLeft = byMiles ? nextDueMiles! - estimatedOdometer! : null;
  const nextDueDate = byDays ? addDays(plan.lastDoneAt!, plan.intervalDays!) : null;
  const daysLeft = byDays ? Math.round((Date.parse(`${nextDueDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY) : null;

  const milesProgress = byMiles ? (estimatedOdometer! - plan.lastDoneOdometer!) / plan.intervalMiles! : 0;
  const daysProgress = byDays ? (plan.intervalDays! - daysLeft!) / plan.intervalDays! : 0;
  const progress = Math.max(0, milesProgress, daysProgress);

  const overdue = (milesLeft != null && milesLeft < 0) || (daysLeft != null && daysLeft < 0);
  const soonMiles = byMiles ? Math.max(SOON_MILES_MIN, plan.intervalMiles! * 0.1) : 0;
  const soon = (milesLeft != null && milesLeft <= soonMiles) || (daysLeft != null && daysLeft <= SOON_DAYS);

  return {
    status: overdue ? "OVERDUE" : soon ? "DUE_SOON" : "OK",
    nextDueMiles,
    milesLeft,
    nextDueDate,
    daysLeft,
    progress,
  };
}

/** Ordem de gravidade para listar alertas: vencidos primeiro. */
export const STATUS_RANK: Record<PlanStatus, number> = { OVERDUE: 0, DUE_SOON: 1, NO_HISTORY: 2, OK: 3 };

/** Planos padrão de um cavalo mecânico classe 8 (podem ser ajustados por caminhão). */
export const DEFAULT_PLANS = [
  { key: "pmA", type: "PREVENTIVE", intervalMiles: 25_000, intervalDays: 180 },
  { key: "pmB", type: "PREVENTIVE", intervalMiles: 50_000, intervalDays: 365 },
  { key: "dot", type: "INSPECTION", intervalMiles: null, intervalDays: 365 },
  { key: "tires", type: "TIRES", intervalMiles: 50_000, intervalDays: null },
] as const;
