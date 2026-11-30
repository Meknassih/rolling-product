"use client";

import { addMonths, parseIso } from "@/lib/engine/dates";
import type { DayNumber, MonthlyRow } from "@/lib/engine/types";
import { formatEurCompact, formatMonth, formatSignedEur } from "@/lib/format";
import type { Band, XMap } from "./layout";

interface Props {
  monthly: MonthlyRow[];
  startDay: DayNumber;
  endDay: DayNumber;
  band: Band;
  xm: XMap;
}

/** One cell per month with its net cash flow: green if ≥ target, red if below. */
export default function MonthStrip({ monthly, startDay, endDay, band, xm }: Props) {
  return (
    <g aria-label="Monthly net cash flow">
      {monthly.map((row) => {
        const first = parseIso(`${row.month}-01`) ?? startDay;
        const from = Math.max(first, startDay);
        const to = Math.min(addMonths(first, 1), endDay + 1);
        const x0 = xm.x(from);
        const x1 = xm.x(to);
        if (x1 < -1 || x0 > xm.x(xm.view.end) + 1) return null;
        const w = Math.max(0, x1 - x0 - 1);
        const ok = row.vsTarget >= 0;
        const color = ok ? "var(--color-positive)" : "var(--color-negative)";
        // Only draw a label that fits its cell (~6.2 px per character at 11 px).
        const fits = (t: string) => t.length * 6.2 + 8 <= w;
        const full = formatSignedEur(row.netCashFlow);
        const compact = formatEurCompact(row.netCashFlow);
        const label = fits(full) ? full : fits(compact) ? compact : "";
        return (
          <g key={row.month}>
            <title>{`${formatMonth(row.month)}: ${formatSignedEur(row.netCashFlow)} (${formatSignedEur(row.vsTarget)} vs target)`}</title>
            <rect x={x0 + 0.5} y={band.top + 3} width={w} height={band.height - 6} rx={2} fill={color} fillOpacity={0.16} stroke={color} strokeOpacity={0.45} />
            {label && (
              <text x={x0 + w / 2} y={band.top + band.height / 2 + 4} textAnchor="middle" fontSize={11} fill={color} className="tabular-nums">
                {label}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
