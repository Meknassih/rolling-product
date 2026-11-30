import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  firstOfMonth,
  horizonEndDay,
  isFirstOfMonth,
  isValidIso,
  monthKey,
  monthKeysBetween,
  parseIso,
  toIso,
} from "../dates";

const day = (iso: string) => parseIso(iso)!;

describe("ISO ↔ day number", () => {
  it("uses UTC days since 1970-01-01", () => {
    expect(parseIso("1970-01-01")).toBe(0);
    expect(parseIso("1970-01-02")).toBe(1);
    expect(parseIso("2026-01-01")).toBe(20454);
  });

  it("round-trips across DST changes and leap days", () => {
    for (const iso of ["2026-03-29", "2026-10-25", "2028-02-29", "2026-12-31", "0050-06-15"]) {
      expect(toIso(day(iso))).toBe(iso);
    }
  });

  it("rejects invalid dates without throwing", () => {
    for (const bad of ["2026-02-31", "2026-13-01", "2026-00-10", "2027-02-29", "2026-1-1", "", "x", null, undefined, 42]) {
      expect(parseIso(bad)).toBeNull();
      expect(isValidIso(bad)).toBe(false);
    }
  });

  it("consecutive days differ by exactly 1 across DST", () => {
    expect(day("2026-03-30") - day("2026-03-29")).toBe(1);
    expect(day("2026-10-26") - day("2026-10-25")).toBe(1);
  });
});

describe("addDays / addMonths", () => {
  it("adds days, including negative ones", () => {
    expect(toIso(addDays(day("2026-12-30"), 3))).toBe("2027-01-02");
    expect(toIso(addDays(day("2026-03-01"), -1))).toBe("2026-02-28");
  });

  it("adds months and clamps to the end of the month", () => {
    expect(toIso(addMonths(day("2026-01-15"), 1))).toBe("2026-02-15");
    expect(toIso(addMonths(day("2026-01-31"), 1))).toBe("2026-02-28");
    expect(toIso(addMonths(day("2028-01-31"), 1))).toBe("2028-02-29");
    expect(toIso(addMonths(day("2026-11-30"), 3))).toBe("2027-02-28");
    expect(toIso(addMonths(day("2026-03-31"), -1))).toBe("2026-02-28");
    expect(toIso(addMonths(day("2026-05-10"), 24))).toBe("2028-05-10");
  });
});

describe("months", () => {
  it("builds YYYY-MM keys", () => {
    expect(monthKey(day("2026-01-01"))).toBe("2026-01");
    expect(monthKey(day("2026-12-31"))).toBe("2026-12");
  });

  it("detects the 1st of a month", () => {
    expect(isFirstOfMonth(day("2026-02-01"))).toBe(true);
    expect(isFirstOfMonth(day("2026-02-02"))).toBe(false);
    expect(toIso(firstOfMonth(day("2026-02-17")))).toBe("2026-02-01");
  });

  it("lists every month touched by an inclusive range", () => {
    expect(monthKeysBetween(day("2026-11-15"), day("2027-02-01"))).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(monthKeysBetween(day("2026-11-15"), day("2026-11-15"))).toEqual(["2026-11"]);
  });
});

describe("end of horizon", () => {
  it("is start + horizonMonths months, and that day is included", () => {
    const start = day("2026-01-01");
    const end = horizonEndDay(start, 24);
    expect(toIso(end)).toBe("2028-01-01");
    // Inclusive: 730 days in 2026–2027 + the last day.
    expect(end - start + 1).toBe(730 + 1);
    expect(monthKeysBetween(start, end)).toHaveLength(25);
  });

  it("clamps a start on the 31st", () => {
    expect(toIso(horizonEndDay(day("2026-08-31"), 6))).toBe("2027-02-28");
  });

  it("handles a 1-month horizon", () => {
    expect(toIso(horizonEndDay(day("2026-11-30"), 1))).toBe("2026-12-30");
  });
});
