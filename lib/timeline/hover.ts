// Hover readout: the simulated values under the cursor. Pure.
import { monthKey } from "@/lib/engine/dates";
import type { DailyPoint, DayNumber, MonthlyRow, Projection } from "@/lib/engine/types";

export interface HoverReadout {
  day: DayNumber;
  point: DailyPoint;
  /** The month containing `day` (null if missing from the projection). */
  month: MonthlyRow | null;
}

/**
 * Values at a (fractional) day number: the end-of-day point of the day under the cursor and its
 * month row. Null outside the simulated days.
 */
export function hoverReadout(projection: Pick<Projection, "startDay" | "endDay" | "daily" | "monthly">, day: number): HoverReadout | null {
  if (!Number.isFinite(day)) return null;
  const d = Math.floor(day);
  if (d < projection.startDay || d > projection.endDay) return null;
  const point = projection.daily[d - projection.startDay];
  if (!point) return null;
  const key = monthKey(d);
  return { day: d, point, month: projection.monthly.find((m) => m.month === key) ?? null };
}
