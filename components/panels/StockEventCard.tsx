"use client";

import { useMemo } from "react";
import type { Projection, StockEvent } from "@/lib/engine/types";
import { formatCartons, formatDay } from "@/lib/format";
import { stockEventDetails } from "@/lib/timeline/markers";
import { dispatch } from "@/lib/state/store";
import { Button } from "@/components/ui/inputs";

/** Read-only card for a stock-out or low-stock marker. */
export default function StockEventCard({ projection, event }: { projection: Projection; event: StockEvent }) {
  const d = useMemo(() => stockEventDetails(projection, event), [projection, event]);
  const isOut = event.type === "stockout";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${isOut ? "bg-marker-stockout" : "bg-marker-low-stock"}`}
            aria-hidden
          />
          {isOut ? "Stock-out" : "Low stock"}
        </h2>
        <Button variant="ghost" onClick={() => dispatch({ type: "deselect" })} aria-label="Close">
          ✕
        </Button>
      </div>
      <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-sm">
        <dt className="text-muted">Date</dt>
        <dd>{formatDay(d.day)}</dd>
        <dt className="text-muted">Stock level</dt>
        <dd className="tabular-nums">{formatCartons(d.stock)} ctn</dd>
        <dt className="text-muted">Cartons lost</dt>
        <dd className="tabular-nums">
          {formatCartons(d.lostCartons)} ctn{" "}
          <span className="text-muted">
            {d.nextArrivalDay !== null ? `until the next arrival (${formatDay(d.nextArrivalDay)})` : "until the end of the horizon"}
          </span>
        </dd>
      </dl>
    </div>
  );
}
