"use client";

import { scaleLinear } from "d3-scale";
import { useId, useMemo } from "react";
import type { DailyPoint, DayNumber } from "@/lib/engine/types";
import { formatEurCompact } from "@/lib/format";
import { areaPath, decimate, linePath, paddedExtent, visibleSlice, type XY } from "@/lib/timeline/series";
import { mid, type Band, type XMap } from "./layout";

interface Props {
  daily: DailyPoint[];
  startDay: DayNumber;
  band: Band;
  width: number;
  xm: XMap;
}

/** Daily cash balance (red tint below 0 €) and the dimmer capital-tied line. */
export default function BalanceChart({ daily, startDay, band, width, xm }: Props) {
  const clipId = useId();
  const { view } = xm;

  const { balancePts, capitalPts, y, ticks } = useMemo(() => {
    const [from, to] = visibleSlice(daily.length, startDay, view.start, view.end);
    const slice = daily.slice(from, to);
    const [lo, hi] = paddedExtent(
      slice.flatMap((p) => [p.balance, p.capitalTied]),
      [0],
    );
    const y = scaleLinear().domain([lo, hi]).range([band.top + band.height - 4, band.top + 6]);
    const toPts = (key: "balance" | "capitalTied"): XY[] => slice.map((p) => ({ x: xm.x(mid(p.day)), y: y(p[key]) }));
    return { balancePts: decimate(toPts("balance")), capitalPts: decimate(toPts("capitalTied")), y, ticks: y.ticks(4) };
  }, [daily, startDay, view.start, view.end, band.top, band.height, xm]);

  const zeroY = y(0);
  const bottom = band.top + band.height;

  return (
    <g aria-label="Balance chart">
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={zeroY} width={width} height={Math.max(0, bottom - zeroY)} />
        </clipPath>
      </defs>

      {ticks.map((t) => (
        <g key={t}>
          <line x1={0} x2={width} y1={y(t)} y2={y(t)} stroke="var(--color-border)" strokeOpacity={t === 0 ? 1 : 0.35} />
          <text x={6} y={y(t) - 3} fontSize={10} fill="var(--color-muted)">
            {formatEurCompact(t)}
          </text>
        </g>
      ))}

      <path d={areaPath(balancePts, zeroY)} fill="var(--color-negative)" fillOpacity={0.22} clipPath={`url(#${clipId})`} />
      <path d={linePath(capitalPts)} fill="none" stroke="var(--color-capital-tied)" strokeWidth={1.25} strokeDasharray="4 3" />
      <path d={linePath(balancePts)} fill="none" stroke="var(--color-balance-line)" strokeWidth={1.5} />

      <g fontSize={10} fill="var(--color-muted)">
        <text x={width - 6} y={band.top + 12} textAnchor="end">
          <tspan fill="var(--color-balance-line)">━</tspan> Balance <tspan dx={8} fill="var(--color-capital-tied)">┅</tspan> Capital tied up
        </text>
      </g>
    </g>
  );
}
