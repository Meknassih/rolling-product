import { describe, expect, it } from "vitest";
import { parseIso, toIso } from "../dates";
import { createDefaultScenario } from "../defaults";
import { simulateDaily } from "../simulate";
import type { Container, DailyPoint, Scenario, Settings } from "../types";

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
    // Arrives on order day + 0 unless overridden.
    productionDays: 0,
    transitDays: 0,
    autoPlanned: false,
    isLate: false,
    ...over,
  };
}

function at(daily: DailyPoint[], iso: string): DailyPoint {
  const day = parseIso(iso)!;
  const p = daily.find((d) => d.day === day);
  if (!p) throw new Error(`no point for ${iso}`);
  return p;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("daily series shape", () => {
  it("covers startDate to the horizon end, both included", () => {
    const r = simulateDaily(scenario({ startDate: "2026-01-15", horizonMonths: 2 }));
    expect(toIso(r.startDay)).toBe("2026-01-15");
    expect(toIso(r.endDay)).toBe("2026-03-15");
    expect(r.daily).toHaveLength(r.endDay - r.startDay + 1);
    r.daily.forEach((p, i) => expect(p.day).toBe(r.startDay + i));
  });

  it("exposes the safety stock threshold from the default rate", () => {
    const r = simulateDaily(scenario({ safetyStockWeeks: 4, defaultCartonsPerWeek: 70 }));
    expect(r.safetyStock).toBe(280);
  });
});

describe("sales and FIFO", () => {
  it("sells rate / 7 per day", () => {
    const r = simulateDaily(
      scenario({ defaultCartonsPerWeek: 70 }, { initialStock: [{ cartons: 1000, salePricePerCarton: 1, landedCostPerCarton: 0 }] }),
    );
    expect(r.daily[0].sold).toBeCloseTo(10, 9);
    expect(r.daily[0].stock).toBeCloseTo(990, 9);
    expect(r.daily[6].stock).toBeCloseTo(930, 9);
  });

  it("sells FIFO across lots with different prices", () => {
    const r = simulateDaily(
      scenario(
        { defaultCartonsPerWeek: 70 },
        {
          initialStock: [
            { cartons: 15, salePricePerCarton: 10, landedCostPerCarton: 0 },
            { cartons: 10, salePricePerCarton: 20, landedCostPerCarton: 0 },
          ],
          containers: [container({ orderDate: "2026-01-01", cartons: 100, salePricePerCarton: 30 })],
        },
      ),
    );
    // Day 0: 10 from lot A.  Day 1: 5 from A + 5 from B.  Day 2: 5 from B + 5 from the container.
    expect(r.daily[0].cashIn).toBeCloseTo(100, 9);
    expect(r.daily[1].cashIn).toBeCloseTo(5 * 10 + 5 * 20, 9);
    expect(r.daily[2].cashIn).toBeCloseTo(5 * 20 + 5 * 30, 9);
    expect(r.daily[3].cashIn).toBeCloseTo(300, 9);
  });

  it("sells the initial stock before a container arriving the same day", () => {
    const r = simulateDaily(
      scenario(
        { defaultCartonsPerWeek: 70 },
        {
          initialStock: [{ cartons: 20, salePricePerCarton: 5, landedCostPerCarton: 0 }],
          containers: [container({ orderDate: "2026-01-01", salePricePerCarton: 50 })],
        },
      ),
    );
    expect(r.daily[0].stock).toBeCloseTo(110, 9);
    expect(r.daily[0].cashIn).toBeCloseTo(50, 9);
    expect(r.daily[1].cashIn).toBeCloseTo(50, 9);
    expect(r.daily[2].cashIn).toBeCloseTo(500, 9);
  });

  it("keeps the scenario order for containers arriving the same day", () => {
    const r = simulateDaily(
      scenario(
        { defaultCartonsPerWeek: 70 },
        {
          containers: [
            container({ orderDate: "2026-01-01", cartons: 10, salePricePerCarton: 7 }),
            container({ orderDate: "2026-01-01", cartons: 10, salePricePerCarton: 9 }),
          ],
        },
      ),
    );
    expect(r.daily[0].cashIn).toBeCloseTo(70, 9);
    expect(r.daily[1].cashIn).toBeCloseTo(90, 9);
  });

  it("uses month overrides for the sales rate", () => {
    const r = simulateDaily(
      scenario(
        { defaultCartonsPerWeek: 70 },
        {
          monthOverrides: { "2026-02": { cartonsPerWeek: 14 } },
          initialStock: [{ cartons: 10_000, salePricePerCarton: 1, landedCostPerCarton: 0 }],
        },
      ),
    );
    expect(at(r.daily, "2026-01-31").sold).toBeCloseTo(10, 9);
    expect(at(r.daily, "2026-02-01").sold).toBeCloseTo(2, 9);
    expect(at(r.daily, "2026-03-01").sold).toBeCloseTo(10, 9);
  });
});

describe("lost sales", () => {
  it("loses unmet demand on a stock-out, valued at the template sale price", () => {
    const base = scenario(
      { defaultCartonsPerWeek: 70, horizonMonths: 1 },
      { initialStock: [{ cartons: 15, salePricePerCarton: 99, landedCostPerCarton: 0 }] },
    );
    base.settings.containerTemplate = { ...base.settings.containerTemplate, salePricePerCarton: 40 };
    const r = simulateDaily(base);
    expect(r.daily[0]).toMatchObject({ sold: 10, lost: 0 });
    expect(r.daily[1].sold).toBeCloseTo(5, 9);
    expect(r.daily[1].lost).toBeCloseTo(5, 9);
    expect(r.daily[1].stock).toBe(0);
    expect(r.daily[2]).toMatchObject({ sold: 0, lost: 10, stock: 0 });
    // Not backordered: a later arrival doesn't sell the lost cartons.
    const days = r.daily.length; // 2026-01-01 → 2026-02-01 = 32 days
    expect(r.lostCartons).toBeCloseTo(days * 10 - 15, 6);
    expect(r.lostRevenue).toBeCloseTo(r.lostCartons * 40, 6);
  });

  it("does not backorder: an arrival after a stock-out sells only the current demand", () => {
    const r = simulateDaily(
      scenario({ defaultCartonsPerWeek: 70 }, { containers: [container({ orderDate: "2026-01-05", cartons: 100 })] }),
    );
    expect(at(r.daily, "2026-01-04").lost).toBeCloseTo(10, 9);
    expect(at(r.daily, "2026-01-05").sold).toBeCloseTo(10, 9);
    expect(at(r.daily, "2026-01-05").stock).toBeCloseTo(90, 9);
  });

  it("records no lost sales when the rate is 0", () => {
    const r = simulateDaily(scenario({ defaultCartonsPerWeek: 0 }));
    expect(r.lostCartons).toBe(0);
    expect(r.daily.every((p) => p.lost === 0 && p.sold === 0)).toBe(true);
  });
});

describe("charges", () => {
  it("debits charges on the 1st, including day 0 when the start is a 1st", () => {
    const r = simulateDaily(scenario({ defaultMonthlyCharges: 1000, startingCash: 5000 }));
    expect(at(r.daily, "2026-01-01").cashOut).toBe(1000);
    expect(at(r.daily, "2026-01-01").balance).toBe(4000);
    expect(at(r.daily, "2026-01-02").cashOut).toBe(0);
    expect(at(r.daily, "2026-02-01").cashOut).toBe(1000);
  });

  it("has no charge in a start month that begins after the 1st", () => {
    const r = simulateDaily(scenario({ startDate: "2026-01-15", defaultMonthlyCharges: 1000 }));
    const jan = r.daily.filter((p) => toIso(p.day) < "2026-02-01");
    expect(sum(jan.map((p) => p.cashOut))).toBe(0);
    expect(at(r.daily, "2026-02-01").cashOut).toBe(1000);
  });

  it("charges the horizon end day when it is a 1st", () => {
    const r = simulateDaily(scenario({ horizonMonths: 1, defaultMonthlyCharges: 1000 }));
    expect(toIso(r.endDay)).toBe("2026-02-01");
    expect(r.daily[r.daily.length - 1].cashOut).toBe(1000);
  });

  it("uses month overrides for charges", () => {
    const r = simulateDaily(
      scenario({ defaultMonthlyCharges: 1000 }, { monthOverrides: { "2026-02": { charges: 250 } } }),
    );
    expect(at(r.daily, "2026-02-01").cashOut).toBe(250);
    expect(at(r.daily, "2026-03-01").cashOut).toBe(1000);
  });
});

describe("supplier and logistics payments", () => {
  // 21 600 US$ / 1.08 = 20 000 € → 6 000 deposit, 14 000 balance.
  const c = container({
    orderDate: "2026-01-10",
    productCostUsd: 21_600,
    freightEur: 3000,
    dutyEur: 1000,
    productionDays: 30,
    transitDays: 45,
  });

  it("debits each payment on its derived date with FX conversion", () => {
    const r = simulateDaily(scenario({}, { containers: [c] }));
    expect(at(r.daily, "2026-01-10").cashOut).toBeCloseTo(6000, 9);
    expect(at(r.daily, "2026-02-09").cashOut).toBeCloseTo(14_000, 9);
    expect(at(r.daily, "2026-03-26").cashOut).toBeCloseTo(4000, 9);
    expect(sum(r.daily.map((p) => p.cashOut))).toBeCloseTo(24_000, 6);
    expect(r.daily[r.daily.length - 1].balance).toBeCloseTo(-24_000, 6);
  });

  it("applies payment offsets", () => {
    const r = simulateDaily(
      scenario(
        { depositOffsetDays: -5, balanceOffsetDays: 3 },
        { containers: [{ ...c, freightOffsetDays: 10, dutyOffsetDays: -2 }] },
      ),
    );
    expect(at(r.daily, "2026-01-05").cashOut).toBeCloseTo(6000, 9);
    expect(at(r.daily, "2026-02-12").cashOut).toBeCloseTo(14_000, 9);
    expect(at(r.daily, "2026-04-05").cashOut).toBeCloseTo(3000, 9);
    expect(at(r.daily, "2026-03-24").cashOut).toBeCloseTo(1000, 9);
  });

  it("uses the container FX override", () => {
    const r = simulateDaily(scenario({}, { containers: [{ ...c, fxRate: 1.2 }] }));
    // 21 600 / 1.2 = 18 000 € → 5 400 deposit.
    expect(at(r.daily, "2026-01-10").cashOut).toBeCloseTo(5400, 9);
  });

  it("skips payments and arrivals dated before startDate", () => {
    const early = container({
      orderDate: "2025-12-01",
      cartons: 500,
      productCostUsd: 10_800,
      freightEur: 2000,
      productionDays: 10,
      transitDays: 10, // arrives 2025-12-21
    });
    const straddling = container({
      orderDate: "2025-12-20",
      cartons: 300,
      productCostUsd: 10_800,
      freightEur: 2000,
      productionDays: 5, // balance 2025-12-25, before start
      transitDays: 10, // arrives 2026-01-04 → freight on 2026-01-04
    });
    const r = simulateDaily(scenario({ startingCash: 0 }, { containers: [early, straddling] }));
    expect(r.daily[0].cashOut).toBe(0);
    expect(r.daily[0].stock).toBe(0);
    expect(at(r.daily, "2026-01-04").cashOut).toBe(2000);
    expect(at(r.daily, "2026-01-04").stock).toBe(300);
    expect(sum(r.daily.map((p) => p.cashOut))).toBe(2000);
  });

  it("counts a payment and an arrival dated exactly on startDate", () => {
    const r = simulateDaily(
      scenario({}, { containers: [container({ orderDate: "2026-01-01", cartons: 50, productCostUsd: 1080 })] }),
    );
    expect(r.daily[0].cashOut).toBeCloseTo(1000, 9);
    expect(r.daily[0].stock).toBe(50);
  });

  it("ignores invalid containers", () => {
    const r = simulateDaily(
      scenario({}, {
        containers: [
          container({ cartons: 0, productCostUsd: 1000 }),
          container({ orderDate: "not a date", productCostUsd: 1000 }),
        ],
      }),
    );
    expect(r.derived).toHaveLength(0);
    expect(sum(r.daily.map((p) => p.cashOut))).toBe(0);
    expect(r.daily.every((p) => p.stock === 0)).toBe(true);
  });
});

describe("cash-in", () => {
  const withStock = (days: number, horizonMonths = 24) =>
    simulateDaily(
      scenario(
        { defaultCartonsPerWeek: 7, customerPaymentDays: days, horizonMonths },
        { initialStock: [{ cartons: 10_000, salePricePerCarton: 40, landedCostPerCarton: 0 }] },
      ),
    );

  it("collects revenue customerPaymentDays after the sale", () => {
    const r = withStock(45);
    expect(r.daily[44].cashIn).toBe(0);
    expect(r.daily[45].cashIn).toBeCloseTo(40, 9);
    expect(r.daily[45].balance).toBeCloseTo(40, 9);
  });

  it("collects on the same day with 0 payment days", () => {
    const r = withStock(0);
    expect(r.daily[0].cashIn).toBeCloseTo(40, 9);
  });

  it("drops cash-ins after the horizon into receivablesAtEnd", () => {
    const r = withStock(45, 1);
    const days = r.daily.length;
    expect(sum(r.daily.map((p) => p.cashIn))).toBe(0);
    expect(r.receivablesAtEnd).toBeCloseTo(days * 40, 6);

    const r2 = withStock(10, 1);
    expect(sum(r2.daily.map((p) => p.cashIn))).toBeCloseTo((days - 10) * 40, 6);
    expect(r2.receivablesAtEnd).toBeCloseTo(10 * 40, 6);
  });
});

describe("capitalTied", () => {
  const c = container({
    orderDate: "2026-01-10",
    cartons: 100,
    productCostUsd: 21_600,
    freightEur: 3000,
    dutyEur: 1000,
    productionDays: 30,
    transitDays: 45, // arrival 2026-03-26
    salePricePerCarton: 40,
  });

  it("sums payments made for containers not arrived yet", () => {
    const r = simulateDaily(scenario({ defaultCartonsPerWeek: 7 }, { containers: [c] }));
    expect(at(r.daily, "2026-01-09").capitalTied).toBe(0);
    expect(at(r.daily, "2026-01-10").capitalTied).toBeCloseTo(6000, 9);
    expect(at(r.daily, "2026-02-09").capitalTied).toBeCloseTo(20_000, 9);
    expect(at(r.daily, "2026-03-25").capitalTied).toBeCloseTo(20_000, 9);
  });

  it("drops to exactly 0 on the arrival day and excludes stock and receivables", () => {
    const r = simulateDaily(scenario({ defaultCartonsPerWeek: 7, customerPaymentDays: 45 }, { containers: [c] }));
    const arrival = at(r.daily, "2026-03-26");
    expect(arrival.capitalTied).toBe(0);
    expect(arrival.stock).toBeGreaterThan(0);
    expect(at(r.daily, "2026-04-15").capitalTied).toBe(0);
  });

  it("never counts payments dated on or after the arrival", () => {
    const r = simulateDaily(
      scenario({}, { containers: [{ ...c, freightOffsetDays: 5, dutyOffsetDays: 0 }] }),
    );
    expect(at(r.daily, "2026-03-31").cashOut).toBe(3000);
    expect(r.daily.every((p) => p.capitalTied <= 20_000 + 1e-6)).toBe(true);
    expect(at(r.daily, "2026-03-31").capitalTied).toBe(0);
  });

  it("counts freight paid before the arrival", () => {
    const r = simulateDaily(scenario({}, { containers: [{ ...c, freightOffsetDays: -10 }] }));
    expect(at(r.daily, "2026-03-16").capitalTied).toBeCloseTo(23_000, 9);
    expect(at(r.daily, "2026-03-26").capitalTied).toBe(0);
  });

  it("includes payments made before startDate for containers still in transit", () => {
    const r = simulateDaily(scenario({ startDate: "2026-02-01" }, { containers: [c] }));
    // Deposit (01-10) is before the start: no cash-out, but the money is tied up.
    expect(r.daily[0].cashOut).toBe(0);
    expect(r.daily[0].capitalTied).toBeCloseTo(6000, 9);
    expect(at(r.daily, "2026-02-09").capitalTied).toBeCloseTo(20_000, 9);
    expect(at(r.daily, "2026-03-26").capitalTied).toBe(0);
  });

  it("ignores containers that arrived before startDate", () => {
    const r = simulateDaily(scenario({ startDate: "2026-04-01" }, { containers: [c] }));
    expect(r.daily.every((p) => p.capitalTied === 0)).toBe(true);
  });

  it("stays 0 with only initial stock", () => {
    const r = simulateDaily(
      scenario({}, { initialStock: [{ cartons: 100, salePricePerCarton: 40, landedCostPerCarton: 20 }] }),
    );
    expect(r.daily.every((p) => p.capitalTied === 0)).toBe(true);
  });
});

describe("bad inputs", () => {
  it("never throws and produces only finite numbers", () => {
    const bad = {
      id: "x",
      schemaVersion: 1,
      createdAt: "",
      updatedAt: "",
      settings: {
        startDate: "garbage",
        horizonMonths: Infinity,
        startingCash: NaN,
        defaultCartonsPerWeek: -5,
        defaultMonthlyCharges: Infinity,
        fxRate: 0,
        customerPaymentDays: NaN,
        productionDays: -3,
        transitDays: NaN,
        depositPct: 7,
        safetyStockWeeks: NaN,
        containerTemplate: null,
      },
      containers: [
        container({ cartons: NaN }),
        container({ cartons: 10, productCostUsd: Infinity, fxRate: -1, freightEur: NaN, depositOffsetDays: NaN }),
        null,
      ],
      monthOverrides: { "1970-01": { cartonsPerWeek: NaN, charges: -Infinity } },
      initialStock: [{ cartons: Infinity, salePricePerCarton: NaN, landedCostPerCarton: -1 }, null],
    } as unknown as Scenario;

    const r = simulateDaily(bad);
    expect(r.daily.length).toBeGreaterThan(0);
    for (const p of r.daily) {
      for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
    }
    for (const v of [r.lostCartons, r.lostRevenue, r.receivablesAtEnd, r.safetyStock]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("handles missing collections", () => {
    const s = { settings: { startDate: "2026-01-01" } } as unknown as Scenario;
    expect(() => simulateDaily(s)).not.toThrow();
    expect(() => simulateDaily(undefined as unknown as Scenario)).not.toThrow();
  });
});
