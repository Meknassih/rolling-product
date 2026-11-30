import { describe, expect, it } from "vitest";
import { parseIso, toIso } from "@/lib/engine/dates";
import { createDefaultScenario } from "@/lib/engine/defaults";
import { deriveContainer } from "@/lib/engine/derive";
import type { Container } from "@/lib/engine/types";
import { applyMarkerDrag, markerDay } from "../drag";

// Settings: production 30, transit 45, offsets 0.
const settings = createDefaultScenario("2026-01-01").settings;
const day = (iso: string) => parseIso(iso)!;

const base: Container = {
  id: "c",
  label: "C1",
  orderDate: "2026-03-01",
  cartons: 10,
  productCostUsd: 1080,
  freightEur: 100,
  dutyEur: 50,
  salePricePerCarton: 20,
  autoPlanned: true,
  isLate: true,
};

const derived = (c: Container) => deriveContainer(c, settings);

describe("applyMarkerDrag", () => {
  it("order: moves the whole container, every marker follows", () => {
    const c = applyMarkerDrag(base, "order", day("2026-03-11"), settings);
    expect(c.orderDate).toBe("2026-03-11");
    const before = derived(base);
    const after = derived(c);
    expect(after.departureDay - before.departureDay).toBe(10);
    expect(after.arrivalDay - before.arrivalDay).toBe(10);
    expect(after.payments.duty.day - before.payments.duty.day).toBe(10);
  });

  it("departure: changes productionDays, arrival moves with it", () => {
    const c = applyMarkerDrag(base, "departure", day("2026-03-21"), settings);
    expect(c.productionDays).toBe(20);
    expect(c.transitDays).toBeUndefined();
    expect(toIso(derived(c).arrivalDay)).toBe(toIso(day("2026-03-21") + 45));
  });

  it("departure can't go before the order", () => {
    expect(applyMarkerDrag(base, "departure", day("2026-02-01"), settings).productionDays).toBe(0);
  });

  it("arrival: changes transitDays and can't go before the departure", () => {
    const dep = derived(base).departureDay;
    expect(applyMarkerDrag(base, "arrival", dep + 60, settings).transitDays).toBe(60);
    expect(applyMarkerDrag(base, "arrival", dep - 5, settings).transitDays).toBe(0);
  });

  it("deposit: offset relative to the order, may be negative", () => {
    expect(applyMarkerDrag(base, "deposit", day("2026-02-20"), settings).depositOffsetDays).toBe(-9);
  });

  it("balance: offset relative to the departure", () => {
    const dep = derived(base).departureDay;
    expect(applyMarkerDrag(base, "balance", dep + 7, settings).balanceOffsetDays).toBe(7);
  });

  it("freight and duty: offsets relative to the arrival", () => {
    const arr = derived(base).arrivalDay;
    expect(applyMarkerDrag(base, "freight", arr + 3, settings).freightOffsetDays).toBe(3);
    expect(applyMarkerDrag(base, "duty", arr - 4, settings).dutyOffsetDays).toBe(-4);
  });

  it("uses the container's own overrides as the reference", () => {
    const c0 = { ...base, productionDays: 10, transitDays: 5 };
    const arr = day("2026-03-16");
    expect(applyMarkerDrag(c0, "freight", arr + 2, settings).freightOffsetDays).toBe(2);
  });

  it("snaps to whole days", () => {
    expect(applyMarkerDrag(base, "order", day("2026-03-11") + 0.6, settings).orderDate).toBe("2026-03-12");
    expect(applyMarkerDrag(base, "deposit", day("2026-03-01") + 2.4, settings).depositOffsetDays).toBe(2);
  });

  it("clears autoPlanned and isLate and leaves other fields alone", () => {
    const c = applyMarkerDrag(base, "duty", day("2026-06-01"), settings);
    expect(c).toMatchObject({ autoPlanned: false, isLate: false, cartons: 10, label: "C1", orderDate: "2026-03-01" });
    expect(base.autoPlanned).toBe(true);
  });

  it("ignores a non-finite day", () => {
    expect(applyMarkerDrag(base, "order", NaN, settings)).toBe(base);
  });
});

describe("markerDay", () => {
  it("returns each marker's day", () => {
    const d = derived({ ...base, depositOffsetDays: 2 });
    const c = { ...base, depositOffsetDays: 2 };
    expect(markerDay(c, "order", settings)).toBe(d.orderDay);
    expect(markerDay(c, "departure", settings)).toBe(d.departureDay);
    expect(markerDay(c, "arrival", settings)).toBe(d.arrivalDay);
    expect(markerDay(c, "deposit", settings)).toBe(d.orderDay + 2);
    expect(markerDay(c, "duty", settings)).toBe(d.payments.duty.day);
  });
});
