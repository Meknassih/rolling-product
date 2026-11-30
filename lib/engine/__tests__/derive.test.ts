import { describe, expect, it } from "vitest";
import { toIso } from "../dates";
import { createDefaultScenario } from "../defaults";
import {
  cartonsPerWeek,
  chargesFor,
  deriveContainer,
  effectiveContainer,
  safetyStock,
  sanitizeSettings,
  sanitizeStockLot,
} from "../derive";
import type { Container, Settings } from "../types";

function settings(over: Partial<Settings> = {}): Settings {
  return { ...createDefaultScenario("2026-01-01", { id: "s", now: "x" }).settings, ...over };
}

function container(over: Partial<Container> = {}): Container {
  return {
    id: "c1",
    label: "C1",
    orderDate: "2026-01-10",
    cartons: 1000,
    productCostUsd: 21600,
    freightEur: 3000,
    dutyEur: 1000,
    salePricePerCarton: 40,
    autoPlanned: false,
    isLate: false,
    ...over,
  };
}

const iso = (d: number) => toIso(d);

describe("deriveContainer with settings defaults", () => {
  const d = deriveContainer(container(), settings());

  it("derives departure and arrival from the order date", () => {
    expect(d.valid).toBe(true);
    expect(iso(d.orderDay)).toBe("2026-01-10");
    expect(iso(d.departureDay)).toBe("2026-02-09"); // +30
    expect(iso(d.arrivalDay)).toBe("2026-03-26"); // +45
  });

  it("derives the four payment dates", () => {
    expect(iso(d.payments.deposit.day)).toBe("2026-01-10");
    expect(iso(d.payments.balance.day)).toBe("2026-02-09");
    expect(iso(d.payments.freight.day)).toBe("2026-03-26");
    expect(iso(d.payments.duty.day)).toBe("2026-03-26");
  });

  it("converts the product cost with the FX rate (USD per EUR)", () => {
    // 21 600 US$ / 1.08 = 20 000 €
    expect(d.payments.deposit.amount).toBeCloseTo(6000, 9);
    expect(d.payments.balance.amount).toBeCloseTo(14000, 9);
    expect(d.payments.freight.amount).toBe(3000);
    expect(d.payments.duty.amount).toBe(1000);
  });

  it("computes the landed cost per carton", () => {
    expect(d.landedCostPerCarton).toBeCloseTo((20000 + 3000 + 1000) / 1000, 9);
  });
});

describe("deriveContainer with container overrides", () => {
  const d = deriveContainer(
    container({
      fxRate: 1.2,
      productionDays: 10,
      transitDays: 20,
      depositPct: 0.5,
      depositOffsetDays: -5,
      balanceOffsetDays: 3,
      freightOffsetDays: -2,
      dutyOffsetDays: 7,
    }),
    settings(),
  );

  it("uses the overridden lead times and offsets", () => {
    expect(iso(d.departureDay)).toBe("2026-01-20");
    expect(iso(d.arrivalDay)).toBe("2026-02-09");
    expect(iso(d.payments.deposit.day)).toBe("2026-01-05");
    expect(iso(d.payments.balance.day)).toBe("2026-01-23");
    expect(iso(d.payments.freight.day)).toBe("2026-02-07");
    expect(iso(d.payments.duty.day)).toBe("2026-02-16");
  });

  it("uses the overridden FX rate and deposit share", () => {
    // 21 600 / 1.2 = 18 000 €
    expect(d.payments.deposit.amount).toBeCloseTo(9000, 9);
    expect(d.payments.balance.amount).toBeCloseTo(9000, 9);
    expect(d.landedCostPerCarton).toBeCloseTo(22, 9);
  });

  it("follows settings changes when the container has no override", () => {
    const s = settings({ productionDays: 5, transitDays: 5, fxRate: 2, depositPct: 1, balanceOffsetDays: 1 });
    const e = deriveContainer(container(), s);
    expect(iso(e.arrivalDay)).toBe("2026-01-20");
    expect(e.payments.deposit.amount).toBeCloseTo(10800, 9);
    expect(e.payments.balance.amount).toBe(0);
    expect(iso(e.payments.balance.day)).toBe("2026-01-16");
  });
});

describe("effectiveContainer", () => {
  it("merges overrides over settings and keeps identity fields", () => {
    const e = effectiveContainer(container({ transitDays: 60, autoPlanned: true, isLate: true }), settings());
    expect(e).toMatchObject({
      id: "c1",
      label: "C1",
      orderDate: "2026-01-10",
      fxRate: 1.08,
      productionDays: 30,
      transitDays: 60,
      depositPct: 0.3,
      autoPlanned: true,
      isLate: true,
    });
  });
});

describe("month overrides", () => {
  const s = settings({ defaultCartonsPerWeek: 70, defaultMonthlyCharges: 5000 });
  const overrides = { "2026-03": { cartonsPerWeek: 140 }, "2026-04": { charges: 0 }, "2026-05": {} };

  it("falls back to the defaults", () => {
    expect(cartonsPerWeek("2026-02", s, overrides)).toBe(70);
    expect(chargesFor("2026-02", s, overrides)).toBe(5000);
    expect(cartonsPerWeek("2026-05", s, overrides)).toBe(70);
    expect(chargesFor("2026-03", s)).toBe(5000);
  });

  it("applies each field independently, 0 included", () => {
    expect(cartonsPerWeek("2026-03", s, overrides)).toBe(140);
    expect(chargesFor("2026-03", s, overrides)).toBe(5000);
    expect(chargesFor("2026-04", s, overrides)).toBe(0);
    expect(cartonsPerWeek("2026-04", s, overrides)).toBe(70);
  });

  it("treats invalid overrides as missing and clamps negatives to 0", () => {
    const bad = {
      "2026-01": { cartonsPerWeek: NaN, charges: Infinity },
      "2026-02": { cartonsPerWeek: -5, charges: -100 },
      "2026-03": { cartonsPerWeek: null as unknown as number },
    };
    expect(cartonsPerWeek("2026-01", s, bad)).toBe(70);
    expect(chargesFor("2026-01", s, bad)).toBe(5000);
    expect(cartonsPerWeek("2026-02", s, bad)).toBe(0);
    expect(chargesFor("2026-02", s, bad)).toBe(0);
    expect(cartonsPerWeek("2026-03", s, bad)).toBe(70);
  });

  it("safety stock is weeks × default rate, independent of overrides", () => {
    expect(safetyStock(s)).toBe(280);
  });
});

describe("input clamping", () => {
  it("clamps every settings rule", () => {
    const s = sanitizeSettings(
      settings({
        startDate: "2026-02-30",
        horizonMonths: 99,
        startingCash: -1,
        targetMonthlyCashFlow: NaN,
        defaultMonthlyCharges: -Infinity,
        defaultCartonsPerWeek: -3,
        fxRate: 0,
        safetyStockWeeks: -2,
        customerPaymentDays: 12.6,
        productionDays: -4,
        transitDays: 10.4,
        depositPct: 1.5,
        depositOffsetDays: -3.6,
        balanceOffsetDays: NaN,
        containerTemplate: { cartons: -1, productCostUsd: NaN, freightEur: -5, dutyEur: Infinity, salePricePerCarton: 3 },
      }),
    );
    expect(s).toMatchObject({
      startDate: "1970-01-01",
      horizonMonths: 36,
      startingCash: 0,
      targetMonthlyCashFlow: 0,
      defaultMonthlyCharges: 0,
      defaultCartonsPerWeek: 0,
      fxRate: 1.08,
      safetyStockWeeks: 0,
      customerPaymentDays: 13,
      productionDays: 0,
      transitDays: 10,
      depositPct: 1,
      depositOffsetDays: -4,
      balanceOffsetDays: 0,
      containerTemplate: { cartons: 0, productCostUsd: 0, freightEur: 0, dutyEur: 0, salePricePerCarton: 3 },
    });
    expect(sanitizeSettings(settings({ horizonMonths: 0 })).horizonMonths).toBe(1);
    expect(sanitizeSettings(settings({ depositPct: -0.2 })).depositPct).toBe(0);
    expect(sanitizeSettings(settings({ fxRate: -1 })).fxRate).toBe(1.08);
  });

  it("keeps valid settings unchanged", () => {
    const s = settings({ startingCash: 12000, horizonMonths: 36 });
    expect(sanitizeSettings(s)).toEqual(s);
  });

  it("tolerates missing settings fields without throwing", () => {
    const s = sanitizeSettings({ startDate: "2026-01-01" });
    expect(s.horizonMonths).toBe(24);
    expect(s.containerTemplate.cartons).toBe(0);
  });

  it("falls back to settings for invalid container overrides", () => {
    const e = effectiveContainer(
      container({ fxRate: 0, productionDays: NaN, transitDays: -3, depositPct: 2, freightOffsetDays: Infinity }),
      settings(),
    );
    expect(e.fxRate).toBe(1.08);
    expect(e.productionDays).toBe(30);
    expect(e.transitDays).toBe(0);
    expect(e.depositPct).toBe(1);
    expect(e.freightOffsetDays).toBe(0);
  });

  it("clamps container amounts to 0 or more", () => {
    const e = effectiveContainer(
      container({ cartons: -10, productCostUsd: -1, freightEur: NaN, dutyEur: -Infinity, salePricePerCarton: -2 }),
      settings(),
    );
    expect(e).toMatchObject({ cartons: 0, productCostUsd: 0, freightEur: 0, dutyEur: 0, salePricePerCarton: 0 });
  });

  it("marks a 0-carton container invalid with a 0 landed cost, never NaN", () => {
    const d = deriveContainer(container({ cartons: 0 }), settings());
    expect(d.valid).toBe(false);
    expect(d.landedCostPerCarton).toBe(0);
  });

  it("marks an unparseable order date invalid with finite days", () => {
    const d = deriveContainer(container({ orderDate: "nope" }), settings());
    expect(d.valid).toBe(false);
    for (const v of [d.orderDay, d.departureDay, d.arrivalDay, d.payments.deposit.day, d.payments.duty.day]) {
      expect(Number.isFinite(v)).toBe(true);
    }
  });

  it("never produces NaN or Infinity, even from garbage", () => {
    const garbage = {
      orderDate: "2026-01-10",
      cartons: Infinity,
      productCostUsd: NaN,
      fxRate: NaN,
      depositPct: NaN,
    } as unknown as Container;
    const d = deriveContainer(garbage, { fxRate: 0 } as Settings);
    const numbers = [
      d.orderDay,
      d.departureDay,
      d.arrivalDay,
      d.landedCostPerCarton,
      ...Object.values(d.payments).flatMap((p) => [p.day, p.amount]),
    ];
    for (const n of numbers) expect(Number.isFinite(n)).toBe(true);
    expect(() => deriveContainer(undefined as unknown as Container, undefined as unknown as Settings)).not.toThrow();
  });

  it("clamps initial stock lots", () => {
    expect(sanitizeStockLot({ cartons: -1, salePricePerCarton: NaN, landedCostPerCarton: 12 })).toEqual({
      cartons: 0,
      salePricePerCarton: 0,
      landedCostPerCarton: 12,
    });
  });
});
