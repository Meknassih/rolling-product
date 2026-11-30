import { describe, expect, it } from "vitest";
import { areaPath, decimate, linePath, paddedExtent, showDayTicks, visibleSlice } from "../series";

describe("visibleSlice", () => {
  it("covers the visible days plus one on each side, within the series", () => {
    expect(visibleSlice(100, 1000, 1010, 1020)).toEqual([9, 21]);
    expect(visibleSlice(100, 1000, 900, 1005.5)).toEqual([0, 7]);
    expect(visibleSlice(100, 1000, 2000, 2100)).toEqual([0, 0]);
  });
});

describe("decimate", () => {
  it("keeps first, min, max and last per pixel column", () => {
    const pts = Array.from({ length: 1000 }, (_, i) => ({ x: i / 100, y: Math.sin(i) * (i === 500 ? 10 : 1) }));
    const out = decimate(pts);
    expect(out.length).toBeLessThanOrEqual(10 * 4);
    expect(Math.max(...out.map((p) => p.y))).toBe(Math.max(...pts.map((p) => p.y)));
    expect(Math.min(...out.map((p) => p.y))).toBe(Math.min(...pts.map((p) => p.y)));
    expect(out[0]).toBe(pts[0]);
    expect(out[out.length - 1]).toBe(pts[pts.length - 1]);
    const xs = out.map((p) => p.x);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  it("leaves sparse series alone", () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i * 5, y: i }));
    expect(decimate(pts)).toEqual(pts);
  });
});

describe("paddedExtent", () => {
  it("pads, includes extra values and handles flat or empty input", () => {
    expect(paddedExtent([10, 20], [0])).toEqual([0, 21.6]);
    const [lo, hi] = paddedExtent([-10, 10]);
    expect(lo).toBeLessThan(-10);
    expect(hi).toBeGreaterThan(10);
    expect(paddedExtent([5, 5])).toEqual([4, 6]);
    expect(paddedExtent([])).toEqual([0, 1]);
    expect(paddedExtent([NaN, Infinity])).toEqual([0, 1]);
  });
});

describe("paths", () => {
  it("builds line and area paths", () => {
    expect(linePath([{ x: 0, y: 1 }, { x: 2.04, y: 3 }])).toBe("M0,1L2,3");
    expect(areaPath([{ x: 0, y: 1 }, { x: 2, y: 3 }], 10)).toBe("M0,1L2,3L2,10L0,10Z");
    expect(linePath([])).toBe("");
  });
});

describe("day ticks", () => {
  it("appear only when zoomed in far enough", () => {
    expect(showDayTicks(5)).toBe(false);
    expect(showDayTicks(20)).toBe(true);
  });
});
