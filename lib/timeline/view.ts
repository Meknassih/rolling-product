// View range math for the timeline: bounds, zoom anchored on a day, pan. Pure.
// Ranges are in (fractional) day numbers, `end` exclusive. See docs/timeline-ui.md → Zoom & pan.
import type { DayNumber } from "@/lib/engine/types";
import type { ViewRange } from "@/lib/state/reducer";

export const MIN_SPAN_DAYS = 14;
/** 3 years. 3 × 366 so a 36-month horizon (up to 1 097 days, last day included) fits in one view. */
export const MAX_SPAN_DAYS = 3 * 366;
export const MARGIN_DAYS = 30;

export interface Bounds {
  min: number;
  max: number;
}

/** The view can't go before `startDate − 30 d` or after the horizon + 30 d. */
export function viewBounds(startDay: DayNumber, endDay: DayNumber): Bounds {
  return { min: startDay - MARGIN_DAYS, max: endDay + 1 + MARGIN_DAYS };
}

/** The whole horizon, the initial view. */
export function fullRange(startDay: DayNumber, endDay: DayNumber): ViewRange {
  return clampRange({ start: startDay, end: endDay + 1 }, viewBounds(startDay, endDay));
}

/** Smallest and largest allowed span for these bounds. */
function spanLimits(bounds: Bounds): [number, number] {
  const width = bounds.max - bounds.min;
  const max = Math.min(MAX_SPAN_DAYS, width);
  return [Math.min(MIN_SPAN_DAYS, max), max];
}

/** Keeps the span within 14 days–3 years (and the bounds), then shifts the range inside the bounds. */
export function clampRange(range: ViewRange, bounds: Bounds): ViewRange {
  const [minSpan, maxSpan] = spanLimits(bounds);
  let start = Number.isFinite(range.start) ? range.start : bounds.min;
  let span = Number.isFinite(range.end - range.start) ? range.end - start : maxSpan;
  if (span < minSpan || span > maxSpan) {
    const center = start + span / 2;
    span = Math.min(maxSpan, Math.max(minSpan, span));
    start = center - span / 2;
  }
  if (start < bounds.min) start = bounds.min;
  if (start + span > bounds.max) start = bounds.max - span;
  return { start, end: start + span };
}

/**
 * Zooms by `factor` (> 1 zooms out) keeping `anchor` at the same screen position,
 * then clamps. The anchor may drift only when the range hits a bound.
 */
export function zoomAt(range: ViewRange, anchor: number, factor: number, bounds: Bounds): ViewRange {
  const span = range.end - range.start;
  const [minSpan, maxSpan] = spanLimits(bounds);
  const next = Math.min(maxSpan, Math.max(minSpan, span * factor));
  const ratio = span > 0 ? (anchor - range.start) / span : 0.5;
  const start = anchor - ratio * next;
  return clampRange({ start, end: start + next }, bounds);
}

/** Shifts the range by `deltaDays` (positive moves the view later), then clamps. */
export function pan(range: ViewRange, deltaDays: number, bounds: Bounds): ViewRange {
  return clampRange({ start: range.start + deltaDays, end: range.end + deltaDays }, bounds);
}

/** Wheel delta (pixels) → zoom factor. Down/positive zooms out. */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(Math.max(-300, Math.min(300, px)) * 0.002);
}
