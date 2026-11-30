"use client";

import type { Projection, Scenario } from "@/lib/engine/types";
import { useAppState } from "@/lib/state/store";
import ContainerForm from "./ContainerForm";
import MonthOverridesTable from "./MonthOverridesTable";
import StockEventCard from "./StockEventCard";

/** Selected container form, selected stock event card, or the monthly overrides table. */
export default function DetailPanel({ scenario, projection }: { scenario: Scenario; projection: Projection }) {
  const selectedId = useAppState((s) => s.ui.selectedContainerId);
  const stockEvent = useAppState((s) => s.ui.selectedStockEvent);
  const container = selectedId ? scenario.containers.find((c) => c.id === selectedId) : undefined;
  // Show the event as it is in the current projection; it disappears if an edit removed it.
  const liveEvent = stockEvent ? projection.stockEvents.find((e) => e.type === stockEvent.type && e.day === stockEvent.day) : undefined;

  return (
    <section className="rounded-lg border border-border bg-surface p-4" aria-label="Details">
      {container ? (
        <ContainerForm key={container.id} container={container} settings={scenario.settings} />
      ) : liveEvent ? (
        <StockEventCard projection={projection} event={liveEvent} />
      ) : (
        <MonthOverridesTable scenario={scenario} monthly={projection.monthly} />
      )}
    </section>
  );
}
