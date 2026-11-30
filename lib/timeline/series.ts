// Series helpers for the timeline lanes: visible slice, decimation, y domains, ticks. Pure.
import type { DayNumber } from "@/lib/engine/types";

export interface XY {
  x: number;
  y: number;
}

/**
 * Index range [from, to) of a daily series (`daily[i].day === startDay + i`) covering the visible
 * days, plus one point on each side so lines reach the edges.
 */
export function visibleSlice(length: number, startDay: DayNumber, viewStart: number, viewEnd: number): [number, number] {
  const from = Math.max(0, Math.floor(viewStart - startDay) - 1);
  const to = Math.min(length, Math.ceil(viewEnd - startDay) + 1);
  return from < to ? [from, to] : [0, 0];
}

/**
 * Keeps about one point per pixel column: for each column, the first, min, max and last points
 * (in x order), so peaks and dips survive. Points must be sorted by x. Returns the input when it
 * is already sparse enough.
 */
export function decimate(points: XY[], columnWidth = 1): XY[] {
  if (points.length <= 4) return points;
  const out: XY[] = [];
  let i = 0;
  while (i < points.length) {
    const col = Math.floor(points[i].x / columnWidth);
    const first = points[i];
    let min = first;
    let max = first;
    let last = first;
    let j = i + 1;
    while (j < points.length && Math.floor(points[j].x / columnWidth) === col) {
      const p = points[j];
      if (p.y < min.y) min = p;
      if (p.y > max.y) max = p;
      last = p;
      j++;
    }
    const group = [first, min, max, last].filter((p, k, arr) => arr.indexOf(p) === k).sort((a, b) => a.x - b.x);
    out.push(...group);
    i = j;
  }
  return out;
}

/** [min, max] of the values with a small padding. Includes `include` values (e.g. 0). Never empty. */
export function paddedExtent(values: Iterable<number>, include: number[] = [], padding = 0.08): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  for (const v of include) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (max - min < 1e-9) {
    const pad = Math.max(1, Math.abs(max) * 0.1);
    return [min - pad, max + pad];
  }
  const pad = (max - min) * padding;
  return [min === 0 ? 0 : min - pad, max + pad];
}

/** SVG path "M x,y L x,y …". */
export function linePath(points: XY[]): string {
  if (points.length === 0) return "";
  let d = `M${r(points[0].x)},${r(points[0].y)}`;
  for (let i = 1; i < points.length; i++) d += `L${r(points[i].x)},${r(points[i].y)}`;
  return d;
}

/** Closed area between the points and a horizontal baseline. */
export function areaPath(points: XY[], baseline: number): string {
  if (points.length === 0) return "";
  const b = r(baseline);
  return `${linePath(points)}L${r(points[points.length - 1].x)},${b}L${r(points[0].x)},${b}Z`;
}

const r = (x: number) => Math.round(x * 10) / 10;

/** Day ticks are shown once a day is at least this wide. */
export const DAY_TICK_MIN_PX = 14;

export function showDayTicks(pxPerDay: number): boolean {
  return pxPerDay >= DAY_TICK_MIN_PX;
}
