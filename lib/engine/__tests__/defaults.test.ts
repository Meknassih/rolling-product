import { describe, expect, it } from "vitest";
import { createDefaultScenario, nextContainerLabel, SCHEMA_VERSION } from "../defaults";

describe("createDefaultScenario", () => {
  it("is empty, unnamed, starts today and uses the documented defaults", () => {
    const s = createDefaultScenario("2026-11-30", { id: "s1", now: "2026-11-30T10:00:00.000Z" });
    expect(s).toMatchObject({
      id: "s1",
      schemaVersion: SCHEMA_VERSION,
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
      containers: [],
      monthOverrides: {},
      initialStock: [],
    });
    expect(s.name).toBeUndefined();
    expect(s.settings).toEqual({
      startDate: "2026-11-30",
      horizonMonths: 24,
      startingCash: 0,
      targetMonthlyCashFlow: 0,
      defaultMonthlyCharges: 0,
      defaultCartonsPerWeek: 0,
      fxRate: 1.08,
      safetyStockWeeks: 4,
      customerPaymentDays: 45,
      productionDays: 30,
      transitDays: 45,
      depositPct: 0.3,
      depositOffsetDays: 0,
      balanceOffsetDays: 0,
      freightOffsetDays: 0,
      dutyOffsetDays: 0,
      containerTemplate: { cartons: 0, productCostUsd: 0, freightEur: 0, dutyEur: 0, salePricePerCarton: 0 },
    });
  });

  it("generates distinct ids and doesn't share the template object", () => {
    const a = createDefaultScenario("2026-11-30");
    const b = createDefaultScenario("2026-11-30");
    expect(a.id).not.toBe(b.id);
    a.settings.containerTemplate.cartons = 99;
    expect(b.settings.containerTemplate.cartons).toBe(0);
  });
});

describe("nextContainerLabel", () => {
  const labels = (...l: string[]) => l.map((label) => ({ label }));

  it("starts at C1", () => {
    expect(nextContainerLabel([])).toBe("C1");
  });

  it("follows the highest when there is no gap", () => {
    expect(nextContainerLabel(labels("C1", "C2", "C3"))).toBe("C4");
  });

  it("fills the lowest gap", () => {
    expect(nextContainerLabel(labels("C1", "C3"))).toBe("C2");
    expect(nextContainerLabel(labels("C2", "C3"))).toBe("C1");
    expect(nextContainerLabel(labels("C3", "C1", "C2", "C5"))).toBe("C4");
  });

  it("ignores labels not shaped like C<n>", () => {
    expect(nextContainerLabel(labels("C1", "Spring batch", "c2", "C2b"))).toBe("C2");
  });
});
