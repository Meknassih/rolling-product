"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Container, Projection } from "@/lib/engine/types";
import { isInner, isStock } from "@/lib/timeline/markers";
import type { ViewRange } from "@/lib/state/reducer";
import { dispatch, useAppState } from "@/lib/state/store";
import { clampRange, fullRange, pan, viewBounds, wheelFactor, zoomAt, type Bounds } from "@/lib/timeline/view";
import Axis from "./Axis";
import BalanceChart from "./BalanceChart";
import { computeLayout, xMap, type XMap } from "./layout";
import Markers, { type PlacedMarker } from "./Markers";
import MonthStrip from "./MonthStrip";
import StockLane from "./StockLane";

interface Props {
  projection: Projection;
  containers: Container[];
  /** null = the whole horizon. */
  viewRange: ViewRange | null;
}

/** Pixels the pointer may move before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 3;

type Gesture =
  | { type: "pan"; pointerId: number; x0: number; view: ViewRange; moved: boolean }
  | { type: "marker"; pointerId: number; x0: number; marker: PlacedMarker; moved: boolean };

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export default function Timeline({ projection, containers, viewRange }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const selectedId = useAppState((s) => s.ui.selectedContainerId);
  const selectedStockEvent = useAppState((s) => s.ui.selectedStockEvent);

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

  // Esc deselects (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isTypingTarget(e.target)) dispatch({ type: "deselect" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const gesture = useRef<Gesture | null>(null);

  function capture(e: React.PointerEvent) {
    svgRef.current?.setPointerCapture(e.pointerId);
  }

  function onBackgroundPointerDown(e: React.PointerEvent<SVGRectElement>) {
    if (e.button !== 0) return;
    capture(e);
    gesture.current = { type: "pan", pointerId: e.pointerId, x0: e.clientX, view, moved: false };
  }

  function onHandlePointerDown(marker: PlacedMarker, e: React.PointerEvent<SVGGElement>) {
    if (e.button !== 0) return;
    e.stopPropagation();
    capture(e);
    gesture.current = { type: "marker", pointerId: e.pointerId, x0: e.clientX, marker, moved: false };
  }

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    if (!g.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    g.moved = true;
    if (g.type === "pan") dispatch({ type: "setViewRange", range: pan(g.view, -dx / xm.pxPerDay, bounds) });
  }

  function onPointerUp(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = null;
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (g.moved) return;
    // A press without movement is a click.
    if (g.type === "pan") {
      dispatch({ type: "deselect" });
      return;
    }
    const m = g.marker;
    if (isStock(m.kind)) dispatch({ type: "selectStockEvent", event: m.stockEvent ?? null });
    else if (m.containerId) dispatch({ type: "selectContainer", id: m.containerId, focusField: isInner(m.kind) ? m.kind : null });
  }

  function onPointerCancel(e: React.PointerEvent<SVGSVGElement>) {
    if (gesture.current?.pointerId === e.pointerId) gesture.current = null;
  }

  const { width, height } = size;
  const outsideLeft = Math.max(0, xm.x(startDay));
  const outsideRight = Math.min(width, xm.x(endDay + 1));

  return (
    <div
      ref={wrapRef}
      className="relative h-[50vh] min-h-[320px] w-full select-none overflow-hidden bg-surface"
      data-testid="timeline"
      data-view-start={view.start}
      data-view-end={view.end}
    >
      {width > 0 && height > 0 && (
        <svg
          ref={svgRef}
          width={width}
          height={height}
          className="block touch-none"
          role="img"
          aria-label="Timeline"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill="transparent"
            className="cursor-grab active:cursor-grabbing"
            onPointerDown={onBackgroundPointerDown}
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
          <Markers
            projection={projection}
            containers={containers}
            selectedId={selectedId}
            selectedStockEvent={selectedStockEvent}
            layout={layout}
            xm={xm}
            onHandlePointerDown={onHandlePointerDown}
          />
        </svg>
      )}
    </div>
  );
}
