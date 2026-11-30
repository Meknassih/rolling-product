"use client";

import { useMemo } from "react";
import type { Container, Projection, StockEvent } from "@/lib/engine/types";
import { formatCartons, formatDay, formatEur } from "@/lib/format";
import { isInner, isStock, stackHandles, visibleMarkers, type Marker } from "@/lib/timeline/markers";
import { mid, type TimelineLayout, type XMap } from "./layout";
import { HANDLE_H, MARKER_COLOR, MARKER_ICON, MARKER_NAME, SLOT_H } from "./markerStyle";

export interface PlacedMarker extends Marker {
  /** True x of the marker line. */
  x: number;
  /** Handle center, kept on screen. */
  hx: number;
  width: number;
  slot: number;
  text: string;
}

interface Props {
  projection: Projection;
  containers: Container[];
  selectedId: string | null;
  selectedStockEvent: StockEvent | null;
  layout: TimelineLayout;
  xm: XMap;
  /** Pointer down on a handle. Click vs drag is decided by the timeline. */
  onHandlePointerDown: (marker: PlacedMarker, e: React.PointerEvent<SVGGElement>) => void;
  /** Keyboard: Enter/Space selects, ←/→ nudge by a day (Shift: a week). */
  onHandleKeyDown: (marker: PlacedMarker, e: React.KeyboardEvent<SVGGElement>) => void;
}

function handleText(m: Marker, labels: Map<string, string>): string {
  const label = m.containerId ? labels.get(m.containerId) : undefined;
  return (m.kind === "order" || m.kind === "arrival") && label ? `${MARKER_ICON[m.kind]} ${label}` : MARKER_ICON[m.kind];
}

export function markerTitle(m: Marker, labels: Map<string, string>): string {
  const parts = [m.containerId ? labels.get(m.containerId) : undefined, MARKER_NAME[m.kind], formatDay(m.day)];
  if (m.amount !== undefined) parts.push(formatEur(m.amount));
  if (m.stockEvent) parts.push(`${formatCartons(m.stockEvent.stock)} ctn in stock`);
  return parts.filter(Boolean).join(" · ");
}

/** Order/arrival markers, inner markers of the selected container, stock markers. */
export default function Markers({ projection, containers, selectedId, selectedStockEvent, layout, xm, onHandlePointerDown, onHandleKeyDown }: Props) {
  const labels = useMemo(() => new Map(containers.map((c) => [c.id, c.label])), [containers]);
  const late = useMemo(() => new Set(containers.filter((c) => c.isLate).map((c) => c.id)), [containers]);

  const placed = useMemo(() => {
    const width = layout.width;
    const all = visibleMarkers(projection, selectedId)
      .map((m) => {
        const text = handleText(m, labels);
        const w = Math.max(HANDLE_H, text.length * 6.2 + 8);
        const x = xm.x(mid(m.day));
        // The handle stays fully on screen; the line keeps the true position.
        const hx = Math.min(width - w / 2 - 1, Math.max(w / 2 + 1, x));
        return { ...m, x, hx, width: w, text, slot: 0 };
      })
      .filter((m) => m.x >= 0 && m.x <= width);
    // Selected container's markers last so they draw on top.
    all.sort((a, b) => Number(a.containerId === selectedId) - Number(b.containerId === selectedId));
    const slots = stackHandles(all.map((m) => ({ x: m.hx, width: m.width })));
    return all.map((m, i) => ({ ...m, slot: slots[i] }));
  }, [projection, selectedId, labels, xm, layout.width]);

  const sel = selectedId ? projection.containerEvents.filter((e) => e.containerId === selectedId) : [];
  const selOrder = sel.find((e) => e.type === "order");
  const selArrival = sel.find((e) => e.type === "arrival");
  const lineBottom = layout.stock.top + layout.stock.height;

  return (
    <g aria-label="Markers">
      {selOrder && selArrival && (
        <rect
          x={xm.x(mid(selOrder.day))}
          y={layout.balance.top}
          width={Math.max(1, xm.x(mid(selArrival.day)) - xm.x(mid(selOrder.day)))}
          height={lineBottom - layout.balance.top}
          fill="var(--color-marker-order)"
          fillOpacity={0.07}
          pointerEvents="none"
        />
      )}

      {placed.map((m) => {
        const selected = m.containerId !== undefined && m.containerId === selectedId;
        const stockSelected = isStock(m.kind) && selectedStockEvent?.day === m.day && selectedStockEvent.type === m.kind;
        const emphasis = selected || stockSelected;
        const color = MARKER_COLOR[m.kind];
        const top = 2 + m.slot * SLOT_H;
        const dimmed = selectedId !== null && !selected && !isStock(m.kind);
        return (
          <g key={m.key} opacity={dimmed ? 0.55 : 1}>
            <line
              x1={m.x}
              x2={m.x}
              y1={top + HANDLE_H}
              y2={lineBottom}
              stroke={color}
              strokeWidth={emphasis ? 1.5 : 1}
              strokeOpacity={isInner(m.kind) || emphasis ? 0.9 : 0.55}
              strokeDasharray={isStock(m.kind) ? "2 3" : undefined}
              pointerEvents="none"
            />
            <g
              role="button"
              aria-label={markerTitle(m, labels)}
              data-marker={m.key}
              tabIndex={0}
              className={`marker-handle ${isStock(m.kind) ? "cursor-pointer" : "cursor-ew-resize"}`}
              onPointerDown={(e) => onHandlePointerDown(m, e)}
              onKeyDown={(e) => onHandleKeyDown(m, e)}
            >
              <title>{markerTitle(m, labels)}</title>
              <rect
                x={m.hx - m.width / 2}
                y={top}
                width={m.width}
                height={HANDLE_H}
                rx={3}
                fill={emphasis ? color : "var(--color-surface-raised)"}
                stroke={m.containerId && late.has(m.containerId) && m.kind === "order" ? "var(--color-negative)" : color}
                strokeWidth={m.containerId && late.has(m.containerId) && m.kind === "order" ? 2 : 1}
              />
              <text
                x={m.hx}
                y={top + HANDLE_H - 3.5}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={600}
                fill={emphasis ? "var(--color-background)" : color}
                pointerEvents="none"
              >
                {m.text}
              </text>
            </g>
          </g>
        );
      })}
    </g>
  );
}
