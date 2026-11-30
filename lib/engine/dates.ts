// Calendar helpers on UTC day numbers. No local-time Date methods.
import type { DayNumber, IsoDate, MonthKey } from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(n: number, width: number): string {
  return String(n).padStart(width, "0");
}

function daysInMonth(year: number, month0: number): number {
  const d = new Date(0);
  d.setUTCFullYear(year, month0 + 1, 0);
  return d.getUTCDate();
}

function fromYmd(year: number, month0: number, day: number): DayNumber {
  // setUTCFullYear, unlike Date.UTC, doesn't map years 0–99 to 1900–1999.
  const d = new Date(0);
  d.setUTCFullYear(year, month0, day);
  return Math.round(d.getTime() / MS_PER_DAY);
}

function toYmd(day: DayNumber): { year: number; month0: number; date: number } {
  const d = new Date(day * MS_PER_DAY);
  return { year: d.getUTCFullYear(), month0: d.getUTCMonth(), date: d.getUTCDate() };
}

/** Parses a strict `YYYY-MM-DD` date. Returns null for anything invalid (e.g. `2026-02-31`). */
export function parseIso(iso: unknown): DayNumber | null {
  if (typeof iso !== "string") return null;
  const m = ISO_RE.exec(iso);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const date = Number(m[3]);
  if (month < 1 || month > 12 || date < 1 || date > daysInMonth(year, month - 1)) return null;
  return fromYmd(year, month - 1, date);
}

export function isValidIso(iso: unknown): iso is IsoDate {
  return parseIso(iso) !== null;
}

export function toIso(day: DayNumber): IsoDate {
  const { year, month0, date } = toYmd(day);
  return `${pad(year, 4)}-${pad(month0 + 1, 2)}-${pad(date, 2)}`;
}

export function addDays(day: DayNumber, n: number): DayNumber {
  return day + n;
}

/** Adds calendar months, clamping to the end of the month (Jan 31 + 1 → Feb 28/29). */
export function addMonths(day: DayNumber, n: number): DayNumber {
  const { year, month0, date } = toYmd(day);
  const total = year * 12 + month0 + n;
  const y = Math.floor(total / 12);
  const m0 = total - y * 12;
  return fromYmd(y, m0, Math.min(date, daysInMonth(y, m0)));
}

export function monthKey(day: DayNumber): MonthKey {
  const { year, month0 } = toYmd(day);
  return `${pad(year, 4)}-${pad(month0 + 1, 2)}`;
}

export function isFirstOfMonth(day: DayNumber): boolean {
  return toYmd(day).date === 1;
}

export function firstOfMonth(day: DayNumber): DayNumber {
  const { year, month0 } = toYmd(day);
  return fromYmd(year, month0, 1);
}

/** Last simulated day: `startDay + horizonMonths` months, included in the simulation. */
export function horizonEndDay(startDay: DayNumber, horizonMonths: number): DayNumber {
  return addMonths(startDay, horizonMonths);
}

/** Every month key touched by the inclusive range [fromDay, toDay], in order. */
export function monthKeysBetween(fromDay: DayNumber, toDay: DayNumber): MonthKey[] {
  const keys: MonthKey[] = [];
  for (let d = firstOfMonth(fromDay); d <= toDay; d = addMonths(d, 1)) keys.push(monthKey(d));
  return keys;
}
