import { describe, expect, it } from "vitest";
import { clampRange, fullRange, MAX_SPAN_DAYS, MIN_SPAN_DAYS, pan, viewBounds, wheelFactor, zoomAt } from "../view";

const START = 20_000;
const END = START + 730; // 24 months-ish
const bounds = viewBounds(START, END);

describe("bounds and full range", () => {
  it("allows 30 days before the start and after the horizon", () => {
    expect(bounds).toEqual({ min: START - 30, max: END + 31 });
  });

  it("the initial view shows the whole horizon", () => {
    expect(fullRange(START, END)).toEqual({ start: START, end: END + 1 });
  });

  it("shows a whole 36-month horizon in the initial view", () => {
    // 2028-01-01 → 2031-01-01: 1 097 days with the last day included (two leap days).
    const start = Date.UTC(2028, 0, 1) / 86_400_000;
    const end = Date.UTC(2031, 0, 1) / 86_400_000;
    expect(fullRange(start, end)).toEqual({ start, end: end + 1 });
  });

  it("never shows more than 3 years", () => {
    const r = fullRange(START, START + 2000);
    expect(r.end - r.start).toBe(MAX_SPAN_DAYS);
  });
});

describe("clampRange", () => {
  it("enforces the minimum span around the center", () => {
    const r = clampRange({ start: START + 100, end: START + 102 }, bounds);
    expect(r.end - r.start).toBe(MIN_SPAN_DAYS);
    expect((r.start + r.end) / 2).toBe(START + 101);
  });

  it("shifts the range back inside the bounds", () => {
    expect(clampRange({ start: START - 100, end: START }, bounds)).toEqual({ start: START - 30, end: START + 70 });
    expect(clampRange({ start: END, end: END + 200 }, bounds)).toEqual({ start: END - 169, end: END + 31 });
  });

  it("limits the span to the bounds width for a short horizon", () => {
    const b = viewBounds(START, START + 31);
    const r = clampRange({ start: START - 500, end: START + 500 }, b);
    expect(r).toEqual({ start: b.min, end: b.max });
  });

  it("never returns NaN", () => {
    const r = clampRange({ start: NaN, end: NaN }, bounds);
    expect(Number.isFinite(r.start) && Number.isFinite(r.end)).toBe(true);
  });
});

describe("zoomAt", () => {
  const range = { start: START + 100, end: START + 200 };

  it("keeps the anchor at the same relative position", () => {
    const anchor = START + 125;
    const r = zoomAt(range, anchor, 0.5, bounds);
    expect(r.end - r.start).toBe(50);
    expect((anchor - r.start) / (r.end - r.start)).toBeCloseTo(0.25, 9);
  });

  it("stops at 14 days and 3 years", () => {
    expect(zoomAt(range, START + 150, 0.001, bounds).end - zoomAt(range, START + 150, 0.001, bounds).start).toBe(MIN_SPAN_DAYS);
    const wide = viewBounds(START, START + 2000);
    const r = zoomAt({ start: START, end: START + 1000 }, START + 500, 100, wide);
    expect(r.end - r.start).toBe(MAX_SPAN_DAYS);
  });
});

describe("pan", () => {
  it("moves the range and stops at the bounds", () => {
    expect(pan({ start: START, end: START + 100 }, 10, bounds)).toEqual({ start: START + 10, end: START + 110 });
    expect(pan({ start: START, end: START + 100 }, -1000, bounds)).toEqual({ start: START - 30, end: START + 70 });
  });
});

describe("wheelFactor", () => {
  it("zooms out on positive delta and in on negative, symmetrically", () => {
    expect(wheelFactor(100)).toBeGreaterThan(1);
    expect(wheelFactor(-100)).toBeLessThan(1);
    expect(wheelFactor(100) * wheelFactor(-100)).toBeCloseTo(1, 9);
    expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(48), 9);
  });
});
