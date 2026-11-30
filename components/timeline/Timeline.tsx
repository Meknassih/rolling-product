"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toIso } from "@/lib/engine/dates";
import { deriveContainer } from "@/lib/engine/derive";
import type { Container, ContainerEventType, Projection, Settings } from "@/lib/engine/types";
import { formatDay, formatEur } from "@/lib/format";
import { applyMarkerDrag, markerDay } from "@/lib/timeline/drag";
import { isInner, isStock } from "@/lib/timeline/markers";
import type { ViewRange } from "@/lib/state/reducer";
import { dispatch, useAppState } from "@/lib/state/store";
import { clampRange, fullRange, pan, viewBounds, wheelFactor, zoomAt, type Bounds } from "@/lib/timeline/view";
import Axis from "./Axis";
import BalanceChart from "./BalanceChart";
import { computeLayout, xMap, type XMap } from "./layout";
import Markers, { type PlacedMarker } from "./Markers";
import { MARKER_NAME } from "./markerStyle";
import MonthStrip from "./MonthStrip";
import StockLane from "./StockLane";

interface Props {
  projection: Projection;
  containers: Container[];
  settings: Settings;
  /** null = the whole horizon. */
  viewRange: ViewRange | null;
}

/** Pixels the pointer may move before a press becomes a drag. */
const DRAG_THRESHOLD_PX = 3;
const DOUBLE_CLICK_MS = 400;

type Gesture =
  | { type: "pan"; pointerId: number; x0: number; view: ViewRange; moved: boolean }
  | {
      type: "marker";
      pointerId: number;
      x0: number;
      marker: PlacedMarker;
      moved: boolean;
      /** Stored container being dragged (null for read-only stock markers). */
      origin: Container | null;
      startDay: number;
      lastDay: number;
    };

interface DragTip {
  x: number;
  y: number;
  lines: string[];
}

/** Tooltip text for a dragged marker: date and amount (or lead time). */
function tipLines(c: Container, kind: ContainerEventType, day: number, settings: Settings): string[] {
  const d = deriveContainer(c, settings);
  const head = `${c.label} · ${MARKER_NAME[kind]}`;
  const date = formatDay(day);
  switch (kind) {
    case "order":
      return [head, date];
    case "departure":
      return [head, date, `Production ${d.container.productionDays} d`];
    case "arrival":
      return [head, date, `Transit ${d.container.transitDays} d`];
    default:
      return [head, date, formatEur(d.payments[kind].amount)];
  }
}

function isTypingTarget(t: EventTarget | null): boolean {
  return t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export default function Timeline({ projection, containers, settings, viewRange }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [tip, setTip] = useState<DragTip | null>(null);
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
      if (e.key !== "Escape" || isTypingTarget(e.target) || document.querySelector("dialog[open]")) return;
      dispatch({ type: "deselect" });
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
    const origin = !isStock(marker.kind) ? (containers.find((c) => c.id === marker.containerId) ?? null) : null;
    const startDay = origin ? markerDay(origin, marker.kind as ContainerEventType, settings) : marker.day;
    gesture.current = { type: "marker", pointerId: e.pointerId, x0: e.clientX, marker, moved: false, origin, startDay, lastDay: startDay };
  }

  function localPoint(e: React.PointerEvent) {
    const rect = wrapRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  }

  function selectMarker(m: PlacedMarker) {
    if (isStock(m.kind)) dispatch({ type: "selectStockEvent", event: m.stockEvent ?? null });
    else if (m.containerId) dispatch({ type: "selectContainer", id: m.containerId, focusField: isInner(m.kind) ? m.kind : null });
  }

  function onHandleKeyDown(m: PlacedMarker, e: React.KeyboardEvent<SVGGElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectMarker(m);
      return;
    }
    if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || isStock(m.kind)) return;
    const origin = containers.find((c) => c.id === m.containerId);
    if (!origin) return;
    e.preventDefault();
    const kind = m.kind as ContainerEventType;
    const step = (e.shiftKey ? 7 : 1) * (e.key === "ArrowLeft" ? -1 : 1);
    dispatch({ type: "upsertContainer", container: applyMarkerDrag(origin, kind, markerDay(origin, kind, settings) + step, settings) });
  }

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    if (!g.moved && Math.abs(dx) < DRAG_THRESHOLD_PX) return;
    if (g.type === "pan") {
      g.moved = true;
      dispatch({ type: "setViewRange", range: pan(g.view, -dx / xm.pxPerDay, bounds) });
      return;
    }
    // Stock markers are read-only.
    if (!g.origin) return;
    const kind = g.marker.kind as ContainerEventType;
    if (!g.moved && selectedId !== g.origin.id) dispatch({ type: "selectContainer", id: g.origin.id });
    g.moved = true;
    const day = g.startDay + Math.round(dx / xm.pxPerDay);
    const preview = applyMarkerDrag(g.origin, kind, day, settings);
    if (day !== g.lastDay) {
      g.lastDay = day;
      dispatch({ type: "setDragPreview", container: preview });
    }
    const p = localPoint(e);
    setTip({ ...p, lines: tipLines(preview, kind, day, settings) });
  }

  function onPointerUp(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gesture.current = null;
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId);
    if (g.moved) {
      if (g.type === "marker") {
        setTip(null);
        // Saved only on release, and only if the day changed.
        dispatch(g.lastDay !== g.startDay ? { type: "commitDrag" } : { type: "setDragPreview", container: null });
      }
      return;
    }
    // A press without movement is a click.
    if (g.type === "pan") {
      onBackgroundClick(e);
      return;
    }
    selectMarker(g.marker);
  }

  function onPointerCancel(e: React.PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (g?.pointerId !== e.pointerId) return;
    gesture.current = null;
    if (g.type === "marker" && g.moved) {
      setTip(null);
      dispatch({ type: "setDragPreview", container: null });
    }
  }

  // Pointer capture retargets native dblclick events, so double-clicks are detected here.
  const lastClick = useRef<{ t: number; x: number; y: number } | null>(null);

  /** Click on empty space deselects; a double-click adds a template container ordered on that day. */
  function onBackgroundClick(e: React.PointerEvent) {
    const p = localPoint(e);
    const prev = lastClick.current;
    const isDouble = prev !== null && e.timeStamp - prev.t < DOUBLE_CLICK_MS && Math.hypot(p.x - prev.x, p.y - prev.y) < 6;
    lastClick.current = isDouble ? null : { t: e.timeStamp, ...p };
    if (isDouble) dispatch({ type: "addContainer", orderDate: toIso(Math.floor(xm.day(p.x))) });
    else dispatch({ type: "deselect" });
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
            onHandleKeyDown={onHandleKeyDown}
          />
        </svg>
      )}
      {tip && (
        <div
          role="tooltip"
          data-testid="drag-tooltip"
          className="pointer-events-none absolute z-10 whitespace-nowrap rounded border border-border bg-surface-raised px-2 py-1 text-xs shadow-lg"
          style={{
            left: tip.x > width - 180 ? undefined : tip.x + 14,
            right: tip.x > width - 180 ? width - tip.x + 14 : undefined,
            top: Math.min(Math.max(4, tip.y + 16), Math.max(4, height - 64)),
          }}
        >
          {tip.lines.map((l, i) => (
            <div key={i} className={i === 0 ? "font-medium" : "tabular-nums text-muted"}>
              {l}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
