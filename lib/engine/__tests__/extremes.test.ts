import { describe, expect, it } from "vitest";
import { autoPlan } from "../autoplan";
import { horizonEndDay, parseIso, toIso } from "../dates";
import { createDefaultScenario } from "../defaults";
import { simulate } from "../simulate";
import type { Projection, Scenario } from "../types";

function allFinite(p: Projection) {
  const check = (x: unknown): void => {
    if (typeof x === "number") expect(Number.isFinite(x)).toBe(true);
    else if (x && typeof x === "object") Object.values(x).forEach(check);
  };
  check(p.summary);
  check(p.monthly);
  for (const d of p.daily) check(d);
}

describe("extreme states", () => {
  it("the empty default scenario (everything at 0) simulates cleanly", () => {
    const s = createDefaultScenario("2026-11-30");
    const p = simulate(s);
    allFinite(p);
    expect(p.daily.every((d) => d.balance === 0 && d.stock === 0 && d.capitalTied === 0)).toBe(true);
    expect(p.stockEvents).toEqual([]);
    expect(p.containerEvents).toEqual([]);
    expect(p.summary.requiredCartonsPerWeek).toBe("unreachable");
    // The partial start month (1 day) doesn't count: December is the first full month.
    expect(p.summary.timeToTarget).toEqual({ month: "2026-12", monthsFromStart: 1 });
    expect(autoPlan(s)).toEqual({ containers: [], intervalWeeks: null, added: 0 });
  });

  it("handles a 1-month horizon", () => {
    const s = createDefaultScenario("2026-01-15");
    s.settings.horizonMonths = 1;
    const p = simulate(s);
    expect(toIso(p.endDay)).toBe("2026-02-15");
    expect(p.daily).toHaveLength(32);
    expect(p.monthly.map((r) => r.month)).toEqual(["2026-01", "2026-02"]);
    allFinite(p);
  });

  it("handles a 36-month horizon with ~20 containers", () => {
    const s: Scenario = createDefaultScenario("2026-12-01");
    s.settings = {
      ...s.settings,
      horizonMonths: 36,
      defaultCartonsPerWeek: 120,
      defaultMonthlyCharges: 4000,
      startingCash: 50_000,
      containerTemplate: { cartons: 1000, productCostUsd: 20_000, freightEur: 3000, dutyEur: 1500, salePricePerCarton: 40 },
    };
    s.initialStock = [{ cartons: 600, salePricePerCarton: 40, landedCostPerCarton: 22 }];
    const plan = autoPlan(s);
    expect(plan.added).toBeGreaterThan(15);
    const p = simulate({ ...s, containers: plan.containers });
    const start = parseIso("2026-12-01")!;
    expect(p.daily).toHaveLength(horizonEndDay(start, 36) - start + 1);
    expect(p.monthly).toHaveLength(37);
    allFinite(p);
  });

  it("a rate of 0 with containers: no sales, stock only grows, no stock events", () => {
    const s = createDefaultScenario("2026-01-01");
    s.containers = [
      { id: "a", label: "C1", orderDate: "2026-01-01", cartons: 100, productCostUsd: 1080, freightEur: 0, dutyEur: 0, salePricePerCarton: 10, autoPlanned: false, isLate: false },
    ];
    const p = simulate(s);
    expect(p.daily.every((d) => d.sold === 0 && d.lost === 0)).toBe(true);
    expect(p.daily[p.daily.length - 1].stock).toBe(100);
    expect(p.stockEvents).toEqual([]);
    expect(p.summary.lostCartons).toBe(0);
  });
});
