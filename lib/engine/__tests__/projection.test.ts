import { describe, expect, it } from "vitest";
import { parseIso, toIso } from "../dates";
import { createDefaultScenario } from "../defaults";
import { simulate } from "../simulate";
import type { Container, Scenario, Settings, StockLot } from "../types";

function scenario(over: Partial<Settings> = {}, rest: Partial<Scenario> = {}): Scenario {
  const base = createDefaultScenario("2026-01-01", { id: "s", now: "x" });
  return { ...base, ...rest, settings: { ...base.settings, customerPaymentDays: 0, ...over } };
}

let nextId = 1;
function container(over: Partial<Container> = {}): Container {
  const id = `c${nextId++}`;
  return {
    id,
    label: id,
    orderDate: "2026-01-01",
    cartons: 100,
    productCostUsd: 0,
    freightEur: 0,
    dutyEur: 0,
    salePricePerCarton: 0,
    productionDays: 0,
    transitDays: 0,
    autoPlanned: false,
    isLate: false,
    ...over,
  };
}

const lot = (cartons: number, salePricePerCarton = 0, landedCostPerCarton = 0): StockLot => ({
  cartons,
  salePricePerCarton,
  landedCostPerCarton,
});

const day = (iso: string) => parseIso(iso)!;

describe("monthly rows", () => {
  it("has one row per month, with a partial first month covering only simulated days", () => {
    const p = simulate(
      scenario(
        { startDate: "2026-01-20", horizonMonths: 2, defaultCartonsPerWeek: 7, defaultMonthlyCharges: 100 },
        { initialStock: [lot(1000, 10)] },
      ),
    );
    expect(p.monthly.map((r) => r.month)).toEqual(["2026-01", "2026-02", "2026-03"]);
    const [jan, feb, mar] = p.monthly;
    // 2026-01-20 → 31: 12 days at 1 carton/day, no charge (start after the 1st).
    expect(jan.cartonsSold).toBeCloseTo(12, 9);
    expect(jan.charges).toBe(0);
    expect(jan.cashIn).toBeCloseTo(120, 9);
    expect(jan.netCashFlow).toBeCloseTo(120, 9);
    expect(feb.charges).toBe(100);
    expect(feb.cartonsSold).toBeCloseTo(28, 9);
    // Horizon ends 2026-03-20 (included).
    expect(mar.cartonsSold).toBeCloseTo(20, 9);
  });

  it("includes charges in cashOut and netCashFlow exactly once", () => {
    const p = simulate(
      scenario(
        { defaultMonthlyCharges: 1000, targetMonthlyCashFlow: 500, startingCash: 10_000 },
        { containers: [container({ orderDate: "2026-01-10", freightEur: 300, transitDays: 5 })] },
      ),
    );
    const jan = p.monthly[0];
    expect(jan.charges).toBe(1000);
    expect(jan.cashOut).toBe(1300);
    expect(jan.netCashFlow).toBe(-1300);
    expect(jan.vsTarget).toBe(-1800);
    const total = p.monthly.reduce((a, r) => a + r.netCashFlow, 0);
    expect(10_000 + total).toBeCloseTo(p.daily[p.daily.length - 1].balance, 6);
  });

  it("tracks minBalance and maxCapitalTied per month", () => {
    const p = simulate(
      scenario(
        { startingCash: 1000, productionDays: 0 },
        { containers: [container({ orderDate: "2026-01-10", productCostUsd: 540, fxRate: 1.08, depositPct: 1, transitDays: 30 })] },
      ),
    );
    const [jan, feb] = p.monthly;
    expect(jan.minBalance).toBeCloseTo(500, 9);
    expect(jan.maxCapitalTied).toBeCloseTo(500, 9);
    // Arrival on 2026-02-09: capital released.
    expect(feb.maxCapitalTied).toBeCloseTo(500, 9);
    expect(p.monthly[2].maxCapitalTied).toBe(0);
  });

  it("vsTarget compares against the target", () => {
    const p = simulate(scenario({ targetMonthlyCashFlow: 200 }));
    expect(p.monthly[0].vsTarget).toBe(-200);
  });
});

describe("container events", () => {
  it("emits every event with payment amounts, sorted by day", () => {
    const p = simulate(
      scenario(
        {},
        {
          containers: [
            container({
              id: "A",
              orderDate: "2026-02-01",
              productCostUsd: 1080,
              fxRate: 1.08,
              depositPct: 0.3,
              freightEur: 200,
              dutyEur: 50,
              productionDays: 10,
              transitDays: 20,
              dutyOffsetDays: 3,
            }),
          ],
        },
      ),
    );
    const byType = Object.fromEntries(p.containerEvents.map((e) => [e.type, e]));
    expect(toIso(byType.order.day)).toBe("2026-02-01");
    expect(byType.order.amount).toBeUndefined();
    expect(byType.deposit.amount).toBeCloseTo(300, 9);
    expect(toIso(byType.departure.day)).toBe("2026-02-11");
    expect(byType.balance.amount).toBeCloseTo(700, 9);
    expect(toIso(byType.arrival.day)).toBe("2026-03-03");
    expect(byType.freight.amount).toBe(200);
    expect(toIso(byType.duty.day)).toBe("2026-03-06");
    expect(byType.duty.amount).toBe(50);
    const days = p.containerEvents.map((e) => e.day);
    expect(days).toEqual([...days].sort((a, b) => a - b));
  });

  it("includes events before startDate and skips invalid containers", () => {
    const p = simulate(
      scenario({}, { containers: [container({ orderDate: "2025-12-01" }), container({ cartons: 0 }), container({ orderDate: "bad" })] }),
    );
    expect(p.containerEvents).toHaveLength(7);
    expect(p.containerEvents[0].day).toBe(day("2025-12-01"));
  });
});

describe("stock events", () => {
  it("fires lowStock then stockout once per state change", () => {
    // Safety = 2 weeks × 7 = 14 cartons. 30 cartons at 1/day.
    const p = simulate(
      scenario({ defaultCartonsPerWeek: 7, safetyStockWeeks: 2, horizonMonths: 2 }, { initialStock: [lot(30)] }),
    );
    expect(p.stockEvents.map((e) => [e.type, toIso(e.day)])).toEqual([
      ["lowStock", "2026-01-17"], // 13 left
      ["stockout", "2026-01-30"], // 0 left, demand met that day
    ]);
  });

  it("fires stockout on the day stock reaches 0 even if that day's demand is met", () => {
    const p = simulate(scenario({ defaultCartonsPerWeek: 7, safetyStockWeeks: 0 }, { initialStock: [lot(3)] }));
    expect(p.stockEvents).toEqual([{ type: "stockout", day: day("2026-01-03"), stock: 0 }]);
  });

  it("fires again after a recovery", () => {
    const p = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, safetyStockWeeks: 0, horizonMonths: 1 },
        { initialStock: [lot(2)], containers: [container({ orderDate: "2026-01-10", cartons: 3 })] },
      ),
    );
    expect(p.stockEvents.map((e) => toIso(e.day))).toEqual(["2026-01-02", "2026-01-12"]);
  });

  it("fires lowStock when an arrival lifts stock out of a stock-out but stays under the threshold", () => {
    const p = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, safetyStockWeeks: 2, horizonMonths: 1 },
        { initialStock: [lot(1)], containers: [container({ orderDate: "2026-01-05", cartons: 6 })] },
      ),
    );
    expect(p.stockEvents.map((e) => [e.type, toIso(e.day)])).toEqual([
      ["stockout", "2026-01-01"],
      ["lowStock", "2026-01-05"],
      ["stockout", "2026-01-10"],
    ]);
  });

  it("keeps the threshold at safetyStockWeeks × default rate when a month override changes the rate", () => {
    const p = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, safetyStockWeeks: 4 },
        { monthOverrides: { "2026-01": { cartonsPerWeek: 70 } }, initialStock: [lot(1000)] },
      ),
    );
    expect(p.safetyStock).toBe(28);
    // 1000 − 10/day: drops below 28 on day 98 → in April at 1/day. Jan: 31×10 = 310 → 690 on Feb 1st.
    const low = p.stockEvents.find((e) => e.type === "lowStock")!;
    expect(low.stock).toBeLessThan(28);
    expect(low.stock).toBeGreaterThanOrEqual(27);
  });

  it("does not fire on a 0 rate with no stock", () => {
    expect(simulate(scenario()).stockEvents).toEqual([]);
  });

  it("does not fire a second stockout during a 0-rate month while still empty", () => {
    const p = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, safetyStockWeeks: 0, horizonMonths: 3 },
        { initialStock: [lot(1)], monthOverrides: { "2026-02": { cartonsPerWeek: 0 } } },
      ),
    );
    expect(p.stockEvents).toHaveLength(1);
  });
});

describe("summary", () => {
  it("timeToTarget: first month reaching the target, as an index from the start month", () => {
    const p = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, defaultMonthlyCharges: 100, targetMonthlyCashFlow: 50 },
        // Revenue 31 × 10 = 310 in Jan; stock runs out in early Mar.
        { initialStock: [lot(40, 10)], monthOverrides: { "2026-01": { charges: 500 } } },
      ),
    );
    // Jan: 310 − 500 < 50.  Feb: 90 − 100 < 50... so not reached with these numbers.
    expect(p.summary.timeToTarget).toBeNull();

    const q = simulate(
      scenario(
        { defaultCartonsPerWeek: 7, defaultMonthlyCharges: 100, targetMonthlyCashFlow: 50 },
        { initialStock: [lot(1000, 10)], monthOverrides: { "2026-01": { charges: 500 } } },
      ),
    );
    // Jan: 310 − 500 < 50.  Feb: 280 − 100 = 180 ≥ 50.
    expect(q.summary.timeToTarget).toEqual({ month: "2026-02", monthsFromStart: 1 });
  });

  it("timeToTarget can be the start month when it begins on the 1st", () => {
    const p = simulate(scenario({ targetMonthlyCashFlow: 0 }));
    expect(p.summary.timeToTarget).toEqual({ month: "2026-01", monthsFromStart: 0 });
  });

  it("timeToTarget skips a partial start month (Decided)", () => {
    const p = simulate(scenario({ startDate: "2026-01-31", targetMonthlyCashFlow: 0 }));
    expect(p.summary.timeToTarget).toEqual({ month: "2026-02", monthsFromStart: 1 });
  });

  it("minBalance and peak capitalTied with their dates", () => {
    const p = simulate(
      scenario(
        { startingCash: 1000, defaultMonthlyCharges: 100 },
        { containers: [container({ orderDate: "2026-01-15", productCostUsd: 216, fxRate: 1.08, depositPct: 1, transitDays: 10 })] },
      ),
    );
    expect(p.summary.peakCapitalTied).toEqual({ value: 200, day: day("2026-01-15") });
    expect(p.summary.minBalance.value).toBe(p.daily[p.daily.length - 1].balance);
    expect(toIso(p.summary.minBalance.day)).toBe("2028-01-01");
  });

  it("reports lost sales and receivables", () => {
    const p = simulate(scenario({ defaultCartonsPerWeek: 7, horizonMonths: 1, customerPaymentDays: 45 }, { initialStock: [lot(5, 2)] }));
    expect(p.summary.lostCartons).toBeCloseTo(32 - 5, 9);
    expect(p.summary.receivablesAtEnd).toBeCloseTo(10, 9);
  });
});

describe("requiredCartonsPerWeek", () => {
  const base = { targetMonthlyCashFlow: 1000, defaultMonthlyCharges: 300 };

  it("uses the container margin weighted by cartons", () => {
    // A: 100 × (20 − 10) ; B: 300 × (30 − 10)  → (1000 + 6000) / 400 = 17.5
    const p = simulate(
      scenario(base, {
        containers: [
          container({ cartons: 100, salePricePerCarton: 20, freightEur: 1000 }),
          container({ cartons: 300, salePricePerCarton: 30, freightEur: 3000 }),
        ],
        initialStock: [lot(1, 1000, 0)],
      }),
    );
    expect(p.summary.requiredCartonsPerWeek).toBeCloseTo(((1000 + 300) / 17.5) * (12 / 52), 9);
  });

  it("falls back to the initial stock lots", () => {
    const p = simulate(scenario(base, { initialStock: [lot(10, 15, 5), lot(30, 25, 5)] }));
    // (10×10 + 30×20) / 40 = 17.5
    expect(p.summary.requiredCartonsPerWeek).toBeCloseTo((1300 / 17.5) * (12 / 52), 9);
  });

  it("falls back to the container template", () => {
    const s = scenario(base);
    s.settings.containerTemplate = { cartons: 100, productCostUsd: 1080, freightEur: 500, dutyEur: 500, salePricePerCarton: 30 };
    // landed = (1000 + 1000) / 100 = 20 → margin 10
    expect(simulate(s).summary.requiredCartonsPerWeek).toBeCloseTo(130 * (12 / 52), 9);
  });

  it("averages the effective charges over the horizon months (overrides included)", () => {
    const s = scenario(
      { ...base, horizonMonths: 1 },
      { initialStock: [lot(1, 20, 10)], monthOverrides: { "2026-02": { charges: 900 } } },
    );
    // Months: 2026-01 (300) and 2026-02 (900) → avg 600.
    expect(simulate(s).summary.requiredCartonsPerWeek).toBeCloseTo((1600 / 10) * (12 / 52), 9);
  });

  it("is unreachable when the margin is ≤ 0", () => {
    expect(simulate(scenario(base, { initialStock: [lot(10, 5, 5)] })).summary.requiredCartonsPerWeek).toBe("unreachable");
    expect(simulate(scenario(base, { initialStock: [lot(10, 4, 5)] })).summary.requiredCartonsPerWeek).toBe("unreachable");
    // Empty default scenario: template has 0 cartons.
    expect(simulate(scenario(base)).summary.requiredCartonsPerWeek).toBe("unreachable");
  });
});

describe("projection with bad inputs", () => {
  it("has no NaN or Infinity anywhere", () => {
    const s = scenario({
      startingCash: NaN,
      fxRate: 0,
      defaultCartonsPerWeek: Infinity,
      targetMonthlyCashFlow: -5,
      horizonMonths: 999,
    } as Partial<Settings>);
    s.containers = [container({ cartons: NaN }), container({ productCostUsd: Infinity, fxRate: -1, cartons: 10 })];
    s.monthOverrides = { "2026-03": { charges: NaN, cartonsPerWeek: -3 } };
    const p = simulate(s);
    const check = (x: unknown): void => {
      if (typeof x === "number") expect(Number.isFinite(x)).toBe(true);
      else if (x && typeof x === "object") Object.values(x).forEach(check);
    };
    check(p.monthly);
    check(p.summary);
    check(p.containerEvents);
    check(p.stockEvents);
  });
});
