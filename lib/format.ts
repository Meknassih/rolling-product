// Number and date formatting for the UI: fr-FR numbers, English text. Pure.
import { parseIso } from "@/lib/engine/dates";
import type { DayNumber, MonthKey } from "@/lib/engine/types";

const nf = (digits: number) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: digits });
const NF0 = nf(0);
const NF2 = nf(2);
const NF4 = nf(4);
const EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const EUR2 = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SIGNED_EUR = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0, signDisplay: "exceptZero" });

/** Avoids "-0". */
const z = (x: number) => (Object.is(x, -0) || Math.abs(x) < 1e-9 ? 0 : x);

export function formatNumber(x: number, digits = 2): string {
  if (!Number.isFinite(x)) return "–";
  return (digits === 0 ? NF0 : digits <= 2 ? NF2 : NF4).format(z(x));
}

/** Rounded to the euro. */
export function formatEur(x: number): string {
  return Number.isFinite(x) ? EUR.format(Math.round(z(x)) || 0) : "–";
}

export function formatEur2(x: number): string {
  return Number.isFinite(x) ? EUR2.format(z(x)) : "–";
}

export function formatSignedEur(x: number): string {
  return Number.isFinite(x) ? SIGNED_EUR.format(Math.round(z(x)) || 0) : "–";
}

export function formatUsd(x: number): string {
  return Number.isFinite(x) ? `${NF0.format(Math.round(z(x)) || 0)}\u00a0US$` : "–";
}

export function formatCartons(x: number): string {
  return Number.isFinite(x) ? NF0.format(Math.round(z(x)) || 0) : "–";
}

/** Fraction 0–1 → "30 %". */
export function formatPercent(fraction: number): string {
  return Number.isFinite(fraction) ? `${NF2.format(z(fraction * 100))} %` : "–";
}

/**
 * Parses a number typed in fr-FR or plain style: "1 234,5", "1234.5", "1 234 567", "-3".
 * Spaces (incl. narrow/no-break) are thousands separators. Returns null if not a number.
 */
export function parseNumber(input: string): number | null {
  let s = input.trim().replace(/[\s  ]/g, "");
  if (s === "") return null;
  s = s.replace(/[€$%]|US/g, "");
  const commas = (s.match(/,/g) ?? []).length;
  const dots = (s.match(/\./g) ?? []).length;
  if (commas > 1 || (commas === 1 && dots > 0) || dots > 1) return null;
  s = s.replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-06" → "Jun 2027". */
export function formatMonth(month: MonthKey): string {
  const [y, m] = month.split("-");
  return `${MONTHS[Number(m) - 1] ?? "?"} ${y}`;
}

/** Day number → "12 Jun 2027". */
export function formatDay(day: DayNumber): string {
  if (!Number.isFinite(day)) return "–";
  const d = new Date(day * 86_400_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function formatIsoDay(iso: string): string {
  const d = parseIso(iso);
  return d === null ? "–" : formatDay(d);
}

/** "Target in 7 months · Jun 2027" / "Target not reached". */
export function formatTimeToTarget(t: { month: MonthKey; monthsFromStart: number } | null): string {
  if (!t) return "Target not reached";
  if (t.monthsFromStart === 0) return `Target this month · ${formatMonth(t.month)}`;
  const n = t.monthsFromStart;
  return `Target in ${n} month${n === 1 ? "" : "s"} · ${formatMonth(t.month)}`;
}


const EUR_COMPACT = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
const NUM_COMPACT = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

/** Short money for chart labels: "12 k€", "-1,5 M€". */
export function formatEurCompact(x: number): string {
  return Number.isFinite(x) ? EUR_COMPACT.format(z(x)) : "–";
}

export function formatNumberCompact(x: number): string {
  return Number.isFinite(x) ? NUM_COMPACT.format(z(x)) : "–";
}
