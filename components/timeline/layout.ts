// Shared geometry for the timeline lanes.
import type { DayNumber } from "@/lib/engine/types";
import type { ViewRange } from "@/lib/state/reducer";

export interface Band {
  top: number;
  height: number;
}

export interface TimelineLayout {
  width: number;
  height: number;
  /** Marker handles and icons. */
  handles: Band;
  balance: Band;
  stock: Band;
  months: Band;
  axis: Band;
}

const HANDLES = 30;
const MONTHS = 30;
const AXIS = 24;

export function computeLayout(width: number, height: number): TimelineLayout {
  const lanes = Math.max(40, height - HANDLES - MONTHS - AXIS);
  const stockH = Math.round(lanes * 0.26);
  const balanceH = lanes - stockH - 6;
  const balanceTop = HANDLES;
  const stockTop = balanceTop + balanceH + 6;
  const monthsTop = stockTop + stockH;
  return {
    width,
    height,
    handles: { top: 0, height: HANDLES },
    balance: { top: balanceTop, height: balanceH },
    stock: { top: stockTop, height: stockH },
    months: { top: monthsTop, height: MONTHS },
    axis: { top: monthsTop + MONTHS, height: AXIS },
  };
}

/** Day number (fractional) ↔ pixel x for the current view. Same mapping as the d3 `scaleUtc`. */
export interface XMap {
  view: ViewRange;
  pxPerDay: number;
  x: (day: number) => number;
  day: (x: number) => number;
}

export function xMap(view: ViewRange, width: number): XMap {
  const span = Math.max(1e-9, view.end - view.start);
  const pxPerDay = width / span;
  return {
    view,
    pxPerDay,
    x: (d: number) => (d - view.start) * pxPerDay,
    day: (x: number) => view.start + x / pxPerDay,
  };
}

/** Center of a simulated day: series points and markers sit here. */
export const mid = (day: DayNumber) => day + 0.5;
