"use client";

import { scaleUtc } from "d3-scale";
import { utcDay, utcMonth } from "d3-time";
import { useMemo } from "react";
import { showDayTicks } from "@/lib/timeline/series";
import type { Band, XMap } from "./layout";

const MS_PER_DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Props {
  xm: XMap;
  width: number;
  /** Gridlines run from here down to the axis. */
  gridTop: number;
  band: Band;
}

/** Month gridlines and labels; day ticks when zoomed in far enough. */
export default function Axis({ xm, width, gridTop, band }: Props) {
  const { view, pxPerDay } = xm;

  const { months, days } = useMemo(() => {
    const x = scaleUtc()
      .domain([new Date(view.start * MS_PER_DAY), new Date(view.end * MS_PER_DAY)])
      .range([0, width]);
    const [d0, d1] = x.domain();
    const months = utcMonth.range(utcMonth.floor(d0), d1).map((d) => ({ date: d, x: x(d) }));
    const days = showDayTicks(pxPerDay) ? utcDay.range(utcDay.ceil(d0), d1).map((d) => ({ date: d, x: x(d) })) : [];
    return { months, days };
  }, [view.start, view.end, width, pxPerDay]);

  // When no month label sits near the left edge, pin the current month there.
  const firstLabelX = months.find((m) => m.x >= 0)?.x ?? Infinity;
  const startDate = new Date(Math.floor(view.start) * MS_PER_DAY);
  const pinned = firstLabelX > 70 ? `${MONTHS[startDate.getUTCMonth()]} ${startDate.getUTCFullYear()}` : null;

  const pxPerMonth = pxPerDay * 30.4;
  // Thin the labels when months get narrow: every month, quarter, or half-year.
  const every = pxPerMonth >= 44 ? 1 : pxPerMonth >= 16 ? 3 : 6;
  const axisY = band.top;

  return (
    <g aria-label="Time axis" fontSize={10} fill="var(--color-muted)">
      {days.map(({ date, x }) => (
        <g key={`d${date.getTime()}`}>
          <line x1={x} x2={x} y1={gridTop} y2={axisY + 5} stroke="var(--color-border)" strokeOpacity={0.25} />
          {pxPerDay >= 22 && (
            <text x={x + pxPerDay / 2} y={axisY + 18} textAnchor="middle" fontSize={9}>
              {date.getUTCDate()}
            </text>
          )}
        </g>
      ))}
      {pinned && (
        <text x={4} y={days.length > 0 ? axisY + 9 : axisY + 15} fill="var(--color-text)">
          {pinned}
        </text>
      )}
      {months.map(({ date, x }) => {
        const m = date.getUTCMonth();
        const showLabel = m % every === 0;
        const label = m === 0 || every > 1 || days.length > 0 ? `${MONTHS[m]} ${date.getUTCFullYear()}` : MONTHS[m];
        return (
          <g key={`m${date.getTime()}`}>
            <line x1={x} x2={x} y1={gridTop} y2={axisY + band.height} stroke="var(--color-border)" strokeOpacity={m === 0 ? 0.9 : 0.55} />
            {showLabel && x >= 0 && x + 3 < width && (
              <text x={x + 4} y={days.length > 0 ? axisY + 9 : axisY + 15} fill={m === 0 ? "var(--color-text)" : undefined}>
                {label}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}
