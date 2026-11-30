// Timeline markers: which ones are visible, handle stacking, stock event details. Pure.
// See docs/timeline-ui.md → Markers.
import type { ContainerEventType, DayNumber, Projection, StockEvent, StockEventType } from "@/lib/engine/types";

export type MarkerKind = ContainerEventType | StockEventType;

export interface Marker {
  key: string;
  kind: MarkerKind;
  day: DayNumber;
  containerId?: string;
  /** EUR, for payment markers. */
  amount?: number;
  /** For stock markers. */
  stockEvent?: StockEvent;
}

/** Inner markers are shown only for the selected container. */
export const INNER_KINDS: readonly ContainerEventType[] = ["deposit", "departure", "balance", "freight", "duty"];
export const isInner = (k: MarkerKind) => (INNER_KINDS as readonly string[]).includes(k);
export const isStock = (k: MarkerKind): k is StockEventType => k === "stockout" || k === "lowStock";

/** Order and arrival always; inner markers for the selected container; stock markers always. */
export function visibleMarkers(projection: Projection, selectedId: string | null): Marker[] {
  const out: Marker[] = [];
  for (const e of projection.containerEvents) {
    if (isInner(e.type) && e.containerId !== selectedId) continue;
    out.push({ key: `${e.containerId}:${e.type}`, kind: e.type, day: e.day, containerId: e.containerId, amount: e.amount });
  }
  for (const e of projection.stockEvents) {
    out.push({ key: `${e.type}:${e.day}`, kind: e.type, day: e.day, stockEvent: e });
  }
  return out;
}

export interface HandleBox {
  x: number;
  width: number;
}

/**
 * Vertical slot for each handle so that none overlap: handles on the same day (same x) and
 * handles closer than their widths get stacked. Greedy, in x order; returns slots in input order.
 */
export function stackHandles(boxes: readonly HandleBox[], gap = 2): number[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[a].x - boxes[b].x || a - b);
  const slots = new Array<number>(boxes.length).fill(0);
  /** Right edge of the last handle placed in each slot. */
  const slotEnds: number[] = [];
  for (const i of order) {
    const left = boxes[i].x - boxes[i].width / 2;
    let slot = slotEnds.findIndex((end) => end + gap <= left);
    if (slot === -1) slot = slotEnds.length;
    slotEnds[slot] = boxes[i].x + boxes[i].width / 2;
    slots[i] = slot;
  }
  return slots;
}

export interface StockEventDetails {
  day: DayNumber;
  stock: number;
  /** Cartons lost from the event day until the next arrival (excluded), or the horizon end. */
  lostCartons: number;
  /** null when no container arrives after the event within the horizon. */
  nextArrivalDay: DayNumber | null;
}

export function stockEventDetails(projection: Projection, event: StockEvent): StockEventDetails {
  let next: DayNumber | null = null;
  for (const e of projection.containerEvents) {
    if (e.type === "arrival" && e.day > event.day && e.day <= projection.endDay && (next === null || e.day < next)) next = e.day;
  }
  const until = next ?? projection.endDay + 1;
  let lost = 0;
  for (let d = Math.max(event.day, projection.startDay); d < until; d++) {
    lost += projection.daily[d - projection.startDay]?.lost ?? 0;
  }
  return { day: event.day, stock: event.stock, lostCartons: lost, nextArrivalDay: next };
}
