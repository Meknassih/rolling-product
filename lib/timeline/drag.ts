// Marker drag rules. Pure. See docs/timeline-ui.md → Markers (drag table, constraints).
import { toIso } from "@/lib/engine/dates";
import { deriveContainer } from "@/lib/engine/derive";
import type { Container, ContainerEventType, DayNumber, Settings } from "@/lib/engine/types";

/**
 * The container after dragging one of its markers to `newDay` (snapped to a whole day).
 * - order: moves the whole container (`orderDate`).
 * - departure: `productionDays` (≥ 0, so not before the order); arrival follows (transit kept).
 * - arrival: `transitDays` (≥ 0, so not before the departure).
 * - deposit / balance / freight / duty: their offset, relative to order / departure / arrival / arrival.
 *   Offsets may be negative.
 * Any drag clears `autoPlanned` and `isLate`.
 */
export function applyMarkerDrag(container: Container, marker: ContainerEventType, newDay: DayNumber, settings: Settings): Container {
  const day = Math.round(newDay);
  if (!Number.isFinite(day)) return container;
  const d = deriveContainer(container, settings);
  const next: Container = { ...container, autoPlanned: false, isLate: false };

  switch (marker) {
    case "order":
      next.orderDate = toIso(day);
      break;
    case "departure":
      next.productionDays = Math.max(0, day - d.orderDay);
      break;
    case "arrival":
      next.transitDays = Math.max(0, day - d.departureDay);
      break;
    case "deposit":
      next.depositOffsetDays = day - d.orderDay;
      break;
    case "balance":
      next.balanceOffsetDays = day - d.departureDay;
      break;
    case "freight":
      next.freightOffsetDays = day - d.arrivalDay;
      break;
    case "duty":
      next.dutyOffsetDays = day - d.arrivalDay;
      break;
  }
  return next;
}

/** Day of a marker for a container (used as the drag origin). */
export function markerDay(container: Container, marker: ContainerEventType, settings: Settings): DayNumber {
  const d = deriveContainer(container, settings);
  switch (marker) {
    case "order":
      return d.orderDay;
    case "departure":
      return d.departureDay;
    case "arrival":
      return d.arrivalDay;
    default:
      return d.payments[marker].day;
  }
}
