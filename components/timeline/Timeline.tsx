"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Projection } from "@/lib/engine/types";
import type { ViewRange } from "@/lib/state/reducer";
import { dispatch } from "@/lib/state/store";
import { clampRange, fullRange, pan, viewBounds, wheelFactor, zoomAt, type Bounds } from "@/lib/timeline/view";
import Axis from "./Axis";
import BalanceChart from "./BalanceChart";
import { computeLayout, xMap, type XMap } from "./layout";
import MonthStrip from "./MonthStrip";
import StockLane from "./StockLane";

interface Props {
  projection: Projection;
  /** null = the whole horizon. */
  viewRange: ViewRange | null;
}

/** Pixels the pointer may move before a press becomes a pan. */
const DRAG_THRESHOLD_PX = 3;

export default function Timeline({ projection, viewRange }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const { startDay, endDay } = projection;
  const bounds = useMemo(() => viewBounds(startDay, endDay), [startDay, endDay]);
  const view = useMemo(
    () => (viewRange ? clampRange(viewRange, bounds) : fullRange(startDay, endDay)),
    [viewRange, bounds, startDay, endDay],
  );
  const layout = useMemo(() => computeLayout(size.width, size.height), [size.width, size.height]);
  const xm = useMemo(() => xMap(view, Math.max(1, size.width)), [view, size.width]);

  // Latest values for the native listeners, updated after each render.
  const live = useRef<{ view: ViewRange; bounds: Bounds; xm: XMap } | null>(null);
  useEffect(() => {
    live.current = { view, bounds, xm };
  }, [view, bounds, xm]);

  // Width and height from ResizeObserver.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Wheel zoom anchored on the cursor. Non-passive so the page never scrolls.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const l = live.current;
      if (!l) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      const rect = el.getBoundingClientRect();
      const anchor = l.xm.day(e.clientX - rect.left);
      dispatch({ type: "setViewRange", range: zoomAt(l.view, anchor, wheelFactor(delta, e.deltaMode), l.bounds) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Drag on empty space pans.
  const panState = useRef<{ pointerId: number; x0: number; view: ViewRange; moved: boolean } | null>(null);

  function onPointerDown(e: React.PointerEvent<SVGRectElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    panState.current = { pointerId: e.pointerId, x0: e.clientX, view, moved: false };
  }

  function onPointerMove(e: React.PointerEvent<SVGRectElement>) {
    const p = panState.current;
    if (!p || p.pointerId !== e.pointerId) return;
    const dx = e.clientX - p.x0;
    if (!p.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    p.moved = true;
    dispatch({ type: "setViewRange", range: pan(p.view, -dx / xm.pxPerDay, bounds) });
  }

  function onPointerUp(e: React.PointerEvent<SVGRectElement>) {
    const p = panState.current;
    if (!p || p.pointerId !== e.pointerId) return;
    panState.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  const { width, height } = size;
  const outsideLeft = Math.max(0, xm.x(startDay));
  const outsideRight = Math.min(width, xm.x(endDay + 1));

  return (
    <div ref={wrapRef} className="relative h-[50vh] min-h-[320px] w-full select-none overflow-hidden bg-surface" data-testid="timeline" data-view-start={view.start} data-view-end={view.end}>
      {width > 0 && height > 0 && (
        <svg width={width} height={height} className="block" role="img" aria-label="Timeline">
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill="transparent"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            data-testid="timeline-background"
          />
          <g pointerEvents="none">
            {/* Outside the simulation */}
            {outsideLeft > 0 && <rect x={0} y={0} width={outsideLeft} height={layout.axis.top} fill="var(--color-background)" fillOpacity={0.55} />}
            {outsideRight < width && (
              <rect x={outsideRight} y={0} width={width - outsideRight} height={layout.axis.top} fill="var(--color-background)" fillOpacity={0.55} />
            )}
            <Axis xm={xm} width={width} gridTop={layout.balance.top} band={layout.axis} />
            <BalanceChart daily={projection.daily} startDay={startDay} band={layout.balance} width={width} xm={xm} />
            <StockLane daily={projection.daily} startDay={startDay} safetyStock={projection.safetyStock} band={layout.stock} width={width} xm={xm} />
            <MonthStrip monthly={projection.monthly} startDay={startDay} endDay={endDay} band={layout.months} xm={xm} />
          </g>
        </svg>
      )}
    </div>
  );
}
