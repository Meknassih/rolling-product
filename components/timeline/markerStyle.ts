import type { MarkerKind } from "@/lib/timeline/markers";

export const MARKER_COLOR: Record<MarkerKind, string> = {
  order: "var(--color-marker-order)",
  deposit: "var(--color-marker-deposit)",
  departure: "var(--color-marker-departure)",
  balance: "var(--color-marker-balance)",
  freight: "var(--color-marker-freight)",
  duty: "var(--color-marker-duty)",
  arrival: "var(--color-marker-arrival)",
  stockout: "var(--color-marker-stockout)",
  lowStock: "var(--color-marker-low-stock)",
};

export const MARKER_NAME: Record<MarkerKind, string> = {
  order: "Order",
  deposit: "Deposit",
  departure: "Departure",
  balance: "Balance payment",
  freight: "Freight payment",
  duty: "Duty payment",
  arrival: "Arrival",
  stockout: "Stock-out",
  lowStock: "Low stock",
};

/** Glyph drawn in the handle. Order and arrival also show the container label. */
export const MARKER_ICON: Record<MarkerKind, string> = {
  order: "▲",
  deposit: "D",
  departure: "⇢",
  balance: "B",
  freight: "F",
  duty: "T",
  arrival: "▼",
  stockout: "!",
  lowStock: "↓",
};

export const HANDLE_H = 14;
export const SLOT_H = 16;
