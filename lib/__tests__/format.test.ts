import { describe, expect, it } from "vitest";
import { parseIso } from "@/lib/engine/dates";
import {
  formatCartons,
  formatDay,
  formatEur,
  formatMonth,
  formatNumber,
  formatPercent,
  formatTimeToTarget,
  formatUsd,
  parseNumber,
} from "../format";
import { checkNumber, RULES } from "../inputRules";

// Intl uses narrow no-break spaces in fr-FR; normalise them for readable assertions.
const sp = (s: string) => s.replace(/[  ]/g, " ");

describe("formatting (fr-FR)", () => {
  it("formats numbers, money and percentages", () => {
    expect(sp(formatNumber(1234.5))).toBe("1 234,5");
    expect(sp(formatEur(-1234.4))).toBe("-1 234 €");
    expect(sp(formatEur(-0.2))).toBe("0 €");
    expect(sp(formatUsd(25000))).toBe("25 000 US$");
    expect(sp(formatPercent(0.3))).toBe("30 %");
    expect(formatCartons(12.6)).toBe("13");
    expect(formatNumber(NaN)).toBe("–");
  });

  it("formats months, days and the time to target", () => {
    expect(formatMonth("2027-06")).toBe("Jun 2027");
    expect(formatDay(parseIso("2027-06-12")!)).toBe("12 Jun 2027");
    expect(formatTimeToTarget({ month: "2027-06", monthsFromStart: 7 })).toBe("Target in 7 months · Jun 2027");
    expect(formatTimeToTarget({ month: "2027-06", monthsFromStart: 1 })).toBe("Target in 1 month · Jun 2027");
    expect(formatTimeToTarget(null)).toBe("Target not reached");
  });
});

describe("parseNumber", () => {
  it("accepts fr-FR and plain input", () => {
    expect(parseNumber("1 234,5")).toBe(1234.5);
    expect(parseNumber("1 234,5 €")).toBe(1234.5);
    expect(parseNumber("1234.5")).toBe(1234.5);
    expect(parseNumber("-3")).toBe(-3);
    expect(parseNumber("30 %")).toBe(30);
    expect(parseNumber("25 000 US$")).toBe(25000);
    expect(parseNumber(",5")).toBe(0.5);
  });

  it("refuses anything else", () => {
    for (const bad of ["", "  ", "abc", "1,2,3", "1.2.3", "1,234.5", "1e5", "--1"]) expect(parseNumber(bad)).toBeNull();
  });
});

describe("input rules", () => {
  it("checks min, exclusive min, max and integers", () => {
    expect(checkNumber(0, RULES.amount)).toBeNull();
    expect(checkNumber(-1, RULES.amount)).not.toBeNull();
    expect(checkNumber(0, RULES.cartons)).not.toBeNull();
    expect(checkNumber(0, RULES.fxRate)).not.toBeNull();
    expect(checkNumber(1.08, RULES.fxRate)).toBeNull();
    expect(checkNumber(101, RULES.percent)).not.toBeNull();
    expect(checkNumber(1.5, RULES.leadDays)).not.toBeNull();
    expect(checkNumber(-5, RULES.offsetDays)).toBeNull();
    expect(checkNumber(37, RULES.horizonMonths)).not.toBeNull();
    expect(checkNumber(0, RULES.horizonMonths)).not.toBeNull();
    expect(checkNumber(36, RULES.horizonMonths)).toBeNull();
  });
});
