import { describe, expect, it } from "vitest";
import { planState } from "@/lib/maintenance";

const today = "2026-12-09";

describe("planState", () => {
  it("em dia quando falta bastante em milhas e dias", () => {
    const s = planState({ intervalMiles: 25000, intervalDays: 180, lastDoneAt: "2026-11-01", lastDoneOdometer: 300000 }, 305000, today);
    expect(s.status).toBe("OK");
    expect(s.milesLeft).toBe(20000);
    expect(s.nextDueDate).toBe("2027-04-30");
    expect(s.progress).toBeCloseTo(0.211, 2);
  });

  it("vence em breve por milhas (≤ 10% do intervalo)", () => {
    const s = planState({ intervalMiles: 25000, intervalDays: 180, lastDoneAt: "2026-11-01", lastDoneOdometer: 300000 }, 323000, today);
    expect(s.status).toBe("DUE_SOON");
    expect(s.milesLeft).toBe(2000);
  });

  it("vencido pelo que chegar primeiro: dias", () => {
    const s = planState({ intervalMiles: 25000, intervalDays: 180, lastDoneAt: "2026-05-01", lastDoneOdometer: 300000 }, 301000, today);
    expect(s.status).toBe("OVERDUE");
    expect(s.daysLeft).toBeLessThan(0);
    expect(s.progress).toBeGreaterThan(1);
  });

  it("plano só por dias (inspeção anual) vence em breve 14 dias antes", () => {
    const s = planState({ intervalMiles: null, intervalDays: 365, lastDoneAt: "2025-12-20", lastDoneOdometer: null }, null, today);
    expect(s.status).toBe("DUE_SOON");
    expect(s.daysLeft).toBe(11);
  });

  it("sem histórico quando nunca foi feito", () => {
    expect(planState({ intervalMiles: 50000, intervalDays: null, lastDoneAt: null, lastDoneOdometer: null }, 400000, today).status).toBe("NO_HISTORY");
  });
});
