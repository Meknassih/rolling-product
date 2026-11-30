import { describe, expect, it } from "vitest";
import { createDefaultScenario } from "@/lib/engine/defaults";
import type { Scenario } from "@/lib/engine/types";
import { migrate, parseScenario } from "../schema";

const base = (): Scenario => createDefaultScenario("2026-01-01", { id: "s", now: "2026-01-01T00:00:00.000Z" });

const withContainer = (over: Record<string, unknown> = {}): unknown => ({
  ...base(),
  containers: [
    {
      id: "c",
      label: "C1",
      orderDate: "2026-02-01",
      cartons: 10,
      productCostUsd: 1,
      freightEur: 1,
      dutyEur: 1,
      salePricePerCarton: 1,
      autoPlanned: false,
      isLate: false,
      ...over,
    },
  ],
});

function errorsOf(raw: unknown): string[] {
  const r = parseScenario(raw);
  return r.ok ? [] : r.errors.map((e) => e.path);
}

describe("scenario schema", () => {
  it("accepts a default scenario", () => {
    const r = parseScenario(base());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual(base());
  });

  it("accepts a container with and without overrides, and month overrides", () => {
    expect(parseScenario(withContainer()).ok).toBe(true);
    expect(parseScenario(withContainer({ fxRate: 1.1, depositPct: 0.5, balanceOffsetDays: -10 })).ok).toBe(true);
    expect(parseScenario({ ...base(), monthOverrides: { "2026-02": { charges: 10 }, "2026-03": {} } }).ok).toBe(true);
  });

  it("rejects bad values and lists the failing fields", () => {
    expect(errorsOf({ ...base(), settings: { ...base().settings, horizonMonths: 37 } })).toEqual(["settings.horizonMonths"]);
    expect(errorsOf({ ...base(), settings: { ...base().settings, horizonMonths: 0 } })).toEqual(["settings.horizonMonths"]);
    expect(errorsOf({ ...base(), settings: { ...base().settings, fxRate: 0 } })).toEqual(["settings.fxRate"]);
    expect(errorsOf({ ...base(), settings: { ...base().settings, startDate: "2026-02-30" } })).toEqual(["settings.startDate"]);
    expect(errorsOf({ ...base(), settings: { ...base().settings, startingCash: -1 } })).toEqual(["settings.startingCash"]);
    expect(errorsOf(withContainer({ cartons: 0 }))).toEqual(["containers.0.cartons"]);
    expect(errorsOf(withContainer({ depositPct: 1.5 }))).toEqual(["containers.0.depositPct"]);
    expect(errorsOf(withContainer({ transitDays: -1 }))).toEqual(["containers.0.transitDays"]);
    expect(errorsOf(withContainer({ productionDays: 1.5 }))).toEqual(["containers.0.productionDays"]);
    expect(errorsOf(withContainer({ freightEur: NaN }))).toEqual(["containers.0.freightEur"]);
    expect(errorsOf(withContainer({ productCostUsd: Infinity }))).toEqual(["containers.0.productCostUsd"]);
    expect(errorsOf({ ...base(), monthOverrides: { "2026-13": {} } })).toEqual(["monthOverrides.2026-13"]);
    expect(errorsOf({ ...base(), initialStock: [{ cartons: -1, salePricePerCarton: 0, landedCostPerCarton: 0 }] })).toEqual([
      "initialStock.0.cartons",
    ]);
    expect(parseScenario(null).ok).toBe(false);
    expect(parseScenario({ ...base(), schemaVersion: 2 }).ok).toBe(false);
  });
});

describe("migrate", () => {
  it("is the identity for v1 and fills a missing version", () => {
    const s = base();
    expect(migrate(s)).toBe(s);
    const { schemaVersion: _, ...noVersion } = s;
    void _;
    expect(parseScenario(noVersion).ok).toBe(true);
    expect(migrate(null)).toBeNull();
  });
});
