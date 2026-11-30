import { describe, expect, it } from "vitest";
import { createDefaultScenario } from "@/lib/engine/defaults";
import { parseIso } from "@/lib/engine/dates";
import { simulate } from "@/lib/engine/simulate";
import type { Container, Scenario } from "@/lib/engine/types";
import { stackHandles, stockEventDetails, visibleMarkers } from "../markers";

function container(id: string, orderDate: string, over: Partial<Container> = {}): Container {
  return {
    id,
    label: id,
    orderDate,
    cartons: 70,
    productCostUsd: 1080,
    freightEur: 100,
    dutyEur: 50,
    salePricePerCarton: 10,
    productionDays: 5,
    transitDays: 5,
    autoPlanned: false,
    isLate: false,
    ...over,
  };
}

function scenario(containers: Container[], stock = 0): Scenario {
  const s = createDefaultScenario("2026-01-01", { id: "s", now: "x" });
  return {
    ...s,
    containers,
    initialStock: stock ? [{ cartons: stock, salePricePerCarton: 10, landedCostPerCarton: 1 }] : [],
    settings: { ...s.settings, defaultCartonsPerWeek: 7, safetyStockWeeks: 0, horizonMonths: 3 },
  };
}

describe("visibleMarkers", () => {
  const p = simulate(scenario([container("A", "2026-01-10"), container("B", "2026-02-10")], 3));

  it("shows order and arrival for every container, and stock markers, with nothing selected", () => {
    const kinds = visibleMarkers(p, null).map((m) => m.key);
    expect(kinds).toEqual(expect.arrayContaining(["A:order", "A:arrival", "B:order", "B:arrival"]));
    expect(kinds.some((k) => k.endsWith(":deposit"))).toBe(false);
    expect(visibleMarkers(p, null).filter((m) => m.kind === "stockout").length).toBeGreaterThan(0);
  });

  it("adds the inner markers of the selected container only", () => {
    const keys = visibleMarkers(p, "A").map((m) => m.key);
    for (const k of ["deposit", "departure", "balance", "freight", "duty"]) expect(keys).toContain(`A:${k}`);
    expect(keys).not.toContain("B:deposit");
    const deposit = visibleMarkers(p, "A").find((m) => m.key === "A:deposit")!;
    expect(deposit.amount).toBeCloseTo(300, 9);
  });
});

describe("stackHandles", () => {
  it("stacks same-day handles vertically", () => {
    expect(stackHandles([{ x: 100, width: 16 }, { x: 100, width: 16 }, { x: 100, width: 16 }])).toEqual([0, 1, 2]);
  });

  it("stacks overlapping handles and reuses free slots", () => {
    const slots = stackHandles([
      { x: 100, width: 16 },
      { x: 110, width: 16 }, // overlaps the first
      { x: 140, width: 16 }, // free again
      { x: 141, width: 16 },
    ]);
    expect(slots).toEqual([0, 1, 0, 1]);
  });

  it("returns slots in input order", () => {
    expect(stackHandles([{ x: 300, width: 10 }, { x: 100, width: 10 }, { x: 300, width: 10 }])).toEqual([0, 0, 1]);
  });
});

describe("stockEventDetails", () => {
  it("sums lost cartons until the next arrival", () => {
    // 3 cartons at 1/day: stock-out on Jan 3; A arrives Jan 20 (order Jan 10 + 10 days).
    const p = simulate(scenario([container("A", "2026-01-10")], 3));
    const out = p.stockEvents.find((e) => e.type === "stockout")!;
    expect(out.day).toBe(parseIso("2026-01-03"));
    const d = stockEventDetails(p, out);
    expect(d.nextArrivalDay).toBe(parseIso("2026-01-20"));
    // Lost on Jan 4 … Jan 19: 16 days × 1 carton.
    expect(d.lostCartons).toBeCloseTo(16, 9);
    expect(d.stock).toBe(0);
  });

  it("runs to the horizon end when nothing arrives later", () => {
    const p = simulate(scenario([], 3));
    const d = stockEventDetails(p, p.stockEvents[0]);
    expect(d.nextArrivalDay).toBeNull();
    expect(d.lostCartons).toBeCloseTo(p.summary.lostCartons, 9);
  });
});
