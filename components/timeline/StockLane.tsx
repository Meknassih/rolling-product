"use client";

import { scaleLinear } from "d3-scale";
import { useMemo } from "react";
import type { DailyPoint, DayNumber } from "@/lib/engine/types";
import { formatNumberCompact } from "@/lib/format";
import { areaPath, decimate, linePath, paddedExtent, visibleSlice } from "@/lib/timeline/series";
import { mid, type Band, type XMap } from "./layout";

interface Props {
  daily: DailyPoint[];
  startDay: DayNumber;
  safetyStock: number;
  band: Band;
  width: number;
  xm: XMap;
  /** Day under the cursor: draws a dot on the stock line. */
  hoverDay?: DayNumber | null;
}

/** Cartons in stock, with the safety stock threshold as a flat dashed line. */
export default function StockLane({ daily, startDay, safetyStock, band, width, xm, hoverDay = null }: Props) {
  const { view } = xm;
  const { line, area, y } = useMemo(() => {
    const [from, to] = visibleSlice(daily.length, startDay, view.start, view.end);
    const slice = daily.slice(from, to);
    const [, hi] = paddedExtent(
      slice.map((p) => p.stock),
      [0, safetyStock],
    );
    const y = scaleLinear().domain([0, hi]).range([band.top + band.height - 2, band.top + 4]);
    const pts = decimate(slice.map((p) => ({ x: xm.x(mid(p.day)), y: y(p.stock) })));
    const base = band.top + band.height;
    // Built here so a hover re-render doesn't rebuild the paths.
    return { line: linePath(pts), area: areaPath(pts, base), y };
  }, [daily, startDay, safetyStock, view.start, view.end, band.top, band.height, xm]);

  const hover = hoverDay !== null ? daily[hoverDay - startDay] : undefined;
  const safetyY = y(safetyStock);
  const top = y.domain()[1];

  return (
    <g aria-label="Stock lane">
      <rect x={0} y={band.top} width={width} height={band.height} fill="var(--color-background)" fillOpacity={0.35} />
      <path d={area} fill="var(--color-stock-area)" fillOpacity={0.25} />
      <path d={line} fill="none" stroke="var(--color-stock-area)" strokeWidth={1.25} />
      {hover && (
        <circle
          data-testid="stock-hover"
          cx={xm.x(mid(hover.day))}
          cy={y(hover.stock)}
          r={3}
          fill={
            hover.stock <= 0 && hover.sold + hover.lost > 0
              ? "var(--color-marker-stockout)"
              : hover.stock < safetyStock
                ? "var(--color-marker-low-stock)"
                : "var(--color-stock-area)"
          }
          stroke="var(--color-surface)"
          strokeWidth={1.5}
        />
      )}
      {safetyStock > 0 && (
        <g>
          <line x1={0} x2={width} y1={safetyY} y2={safetyY} stroke="var(--color-marker-low-stock)" strokeDasharray="5 4" strokeOpacity={0.8} />
          <text x={width - 6} y={safetyY - 3} textAnchor="end" fontSize={10} fill="var(--color-marker-low-stock)">
            Safety {formatNumberCompact(safetyStock)} ctn
          </text>
        </g>
      )}
      <text x={6} y={band.top + 12} fontSize={10} fill="var(--color-muted)">
        Stock · max {formatNumberCompact(top)} ctn
      </text>
    </g>
  );
}
