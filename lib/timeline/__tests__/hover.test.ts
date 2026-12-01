import { describe, expect, it } from "vitest";
import { createDefaultScenario } from "@/lib/engine/defaults";
import { parseIso } from "@/lib/engine/dates";
import { simulate } from "@/lib/engine/simulate";
import { hoverReadout } from "../hover";

// Starts mid-month so the first and last months are partial.
const base = createDefaultScenario("2026-01-15", { id: "s", now: "x" });
const p = simulate({
  ...base,
  initialStock: [{ cartons: 100, salePricePerCarton: 10, landedCostPerCarton: 1 }],
  settings: { ...base.settings, defaultCartonsPerWeek: 7, horizonMonths: 2 },
});
const day = (iso: string) => parseIso(iso)!;

describe("hoverReadout", () => {
  it("floors a fractional day to the day under the cursor and returns its point", () => {
    const d = day("2026-02-03");
    const r = hoverReadout(p, d + 0.97);
    expect(r?.day).toBe(d);
    expect(r?.point).toBe(p.daily[d - p.startDay]);
    expect(r?.month?.month).toBe("2026-02");
  });

  it("is null outside the simulated days", () => {
    expect(hoverReadout(p, p.startDay - 0.01)).toBeNull();
    expect(hoverReadout(p, p.endDay + 1)).toBeNull();
    expect(hoverReadout(p, Number.NaN)).toBeNull();
  });

  it("matches the partial first and last months", () => {
    expect(hoverReadout(p, p.startDay)?.month?.month).toBe("2026-01");
    const last = hoverReadout(p, p.endDay + 0.5);
    expect(last?.day).toBe(p.endDay);
    expect(last?.point).toBe(p.daily[p.daily.length - 1]);
    expect(last?.month?.month).toBe(p.monthly[p.monthly.length - 1].month);
  });
});
