import { describe, expect, it } from "vitest";
import { autoPlan, averageOrderIntervalWeeks, MAX_AUTO_CONTAINERS } from "../autoplan";
import { addDays, parseIso, toIso } from "../dates";
import { createDefaultScenario } from "../defaults";
import { simulateDaily } from "../simulate";
import type { Container, ContainerTemplate, Scenario, Settings, StockLot } from "../types";

const TEMPLATE: ContainerTemplate = { cartons: 100, productCostUsd: 1080, freightEur: 100, dutyEur: 50, salePricePerCarton: 30 };

function scenario(over: Partial<Settings> = {}, rest: Partial<Scenario> = {}): Scenario {
  const base = createDefaultScenario("2026-01-01", { id: "s", now: "x" });
  return {
    ...base,
    ...rest,
    settings: {
      ...base.settings,
      customerPaymentDays: 0,
      defaultCartonsPerWeek: 7,
      safetyStockWeeks: 2,
      productionDays: 10,
      transitDays: 20,
      horizonMonths: 12,
      containerTemplate: TEMPLATE,
      ...over,
    },
  };
}

const lot = (cartons: number): StockLot => ({ cartons, salePricePerCarton: 30, landedCostPerCarton: 10 });

let n = 0;
const ids = () => `id${++n}`;

function manual(over: Partial<Container> = {}): Container {
  return {
    id: "m1",
    label: "C1",
    orderDate: "2026-03-01",
    ...TEMPLATE,
    cartons: 50,
    autoPlanned: false,
    isLate: false,
    ...over,
  };
}

const day = (iso: string) => parseIso(iso)!;

function firstBreach(s: Scenario): number | undefined {
  const sim = simulateDaily(s);
  return sim.daily.find((p) => p.stock < sim.safetyStock - 1e-9)?.day;
}

describe("autoPlan", () => {
  it("orders as late as possible: the order date is the breach day minus the lead time", () => {
    // 100 cartons at 1/day, threshold 14: stock 13 at the end of day 86.
    const s = scenario({}, { initialStock: [lot(100)] });
    const breach = firstBreach(s)!;
    expect(breach).toBe(day("2026-01-01") + 86);
    const r = autoPlan(s, { newId: ids });
    const c = r.containers[0];
    expect(c.orderDate).toBe(toIso(breach - 30));
    expect(c).toMatchObject({ autoPlanned: true, isLate: false, label: "C1", ...TEMPLATE });

    // One day later would breach; with this order date there is none before its arrival.
    const later = { ...s, containers: [{ ...c, orderDate: toIso(breach - 29) }] };
    expect(firstBreach(later)).toBe(breach);
    expect(firstBreach({ ...s, containers: [c] })).toBeGreaterThan(breach);
  });

  it("clamps the order date to startDate and sets isLate", () => {
    const s = scenario({}, { initialStock: [lot(20)] });
    const r = autoPlan(s, { newId: ids });
    expect(r.containers[0]).toMatchObject({ orderDate: "2026-01-01", isLate: true });
    expect(r.containers.slice(1).every((c) => !c.isLate)).toBe(true);
  });

  it("a late container doesn't make the loop repeat the same breach", () => {
    const s = scenario({}, { initialStock: [lot(0)] });
    const r = autoPlan(s, { newId: ids });
    expect(r.containers.filter((c) => c.isLate)).toHaveLength(1);
    // Next container is planned for the first breach after the late one's arrival (day 30).
    const second = r.containers[1];
    expect(parseIso(second.orderDate)!).toBeGreaterThan(day("2026-01-01"));
    expect(r.containers.length).toBeLessThan(20);
  });

  it("leaves no breach after the first arrival when one is avoidable", () => {
    const s = scenario({ horizonMonths: 24 }, { initialStock: [lot(300)] });
    const r = autoPlan(s, { newId: ids });
    expect(r.containers.length).toBeGreaterThan(1);
    expect(firstBreach({ ...s, containers: r.containers })).toBeUndefined();
  });

  it("keeps manual containers in order and replaces previous auto-planned ones", () => {
    const s = scenario(
      {},
      {
        initialStock: [lot(100)],
        containers: [
          manual({ id: "m1", label: "C1" }),
          { ...manual({ id: "old", label: "C2" }), autoPlanned: true },
          manual({ id: "m2", label: "C3", orderDate: "2026-06-01" }),
        ],
      },
    );
    const r = autoPlan(s, { newId: ids });
    expect(r.containers.slice(0, 2).map((c) => c.id)).toEqual(["m1", "m2"]);
    expect(r.containers.some((c) => c.id === "old")).toBe(false);
    expect(r.containers.slice(2).every((c) => c.autoPlanned)).toBe(true);
    // Labels fill the gap left by the removed container.
    expect(r.containers[2].label).toBe("C2");
    expect(r.added).toBe(r.containers.length - 2);
  });

  it("stops when the template has 0 cartons", () => {
    const s = scenario({ containerTemplate: { ...TEMPLATE, cartons: 0 } }, { containers: [{ ...manual(), autoPlanned: true }] });
    const r = autoPlan(s, { newId: ids });
    expect(r).toEqual({ containers: [], intervalWeeks: null, added: 0 });
  });

  it("stops when the rate is 0 over the whole horizon", () => {
    const s = scenario({ defaultCartonsPerWeek: 0 });
    expect(autoPlan(s, { newId: ids }).added).toBe(0);
  });

  it("does not stop when a month override sets a rate above 0", () => {
    const s = scenario(
      { defaultCartonsPerWeek: 0, safetyStockWeeks: 0 },
      { monthOverrides: { "2026-05": { cartonsPerWeek: 7 } } },
    );
    // Threshold is 0, so stock never falls below it: no container, but no early stop either.
    expect(autoPlan(s, { newId: ids }).added).toBe(0);
  });

  it("is capped at 200 containers", () => {
    // 1-carton containers against 7 000 cartons/week: the loop would run far past the cap.
    const s = scenario({ defaultCartonsPerWeek: 7000, containerTemplate: { ...TEMPLATE, cartons: 1 }, horizonMonths: 36 });
    const r = autoPlan(s, { newId: ids });
    expect(r.added).toBe(MAX_AUTO_CONTAINERS);
    expect(r.containers).toHaveLength(MAX_AUTO_CONTAINERS);
  });

  it("returns the average order interval in weeks", () => {
    // 100 cartons last 100 days at 1/day; with a stable rate the interval is 100 days.
    const s = scenario({ horizonMonths: 24 }, { initialStock: [lot(300)] });
    const r = autoPlan(s, { newId: ids });
    expect(r.intervalWeeks).toBeCloseTo(100 / 7, 6);
  });

  it("computes the interval over every container, sorted by order date", () => {
    const cs = [manual({ orderDate: "2026-01-29" }), manual({ orderDate: "2026-01-01" }), manual({ orderDate: "2026-01-15" })];
    expect(averageOrderIntervalWeeks(cs)).toBe(2);
    expect(averageOrderIntervalWeeks(cs.slice(0, 1))).toBeNull();
    expect(averageOrderIntervalWeeks([])).toBeNull();
  });

  it("never throws on bad input", () => {
    const bad = { settings: { horizonMonths: NaN }, containers: null } as unknown as Scenario;
    expect(() => autoPlan(bad, { newId: ids })).not.toThrow();
  });

  it("uses the settings lead times for the order date", () => {
    const s = scenario({ productionDays: 5, transitDays: 5 }, { initialStock: [lot(100)] });
    const r = autoPlan(s, { newId: ids });
    expect(r.containers[0].orderDate).toBe(toIso(addDays(firstBreach(s)!, -10)));
  });
});
