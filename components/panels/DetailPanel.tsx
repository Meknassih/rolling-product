"use client";

import type { Projection, Scenario } from "@/lib/engine/types";
import { useAppState } from "@/lib/state/store";
import MonthOverridesTable from "./MonthOverridesTable";
import StockEventCard from "./StockEventCard";

/** Selected container form, selected stock event card, or the monthly overrides table. */
export default function DetailPanel({ scenario, projection }: { scenario: Scenario; projection: Projection }) {
  const selectedId = useAppState((s) => s.ui.selectedContainerId);
  const stockEvent = useAppState((s) => s.ui.selectedStockEvent);
  const container = selectedId ? scenario.containers.find((c) => c.id === selectedId) : undefined;

  return (
    <section className="rounded-lg border border-border bg-surface p-4" aria-label="Details">
      {container ? (
        <div className="text-sm text-muted">Container {container.label} selected. The form arrives in sprint 10.</div>
      ) : stockEvent ? (
        <StockEventCard projection={projection} event={stockEvent} />
      ) : (
        <MonthOverridesTable scenario={scenario} monthly={projection.monthly} />
      )}
    </section>
  );
}
