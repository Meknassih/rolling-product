"use client";

import { useEffect, useMemo } from "react";
import MonthOverridesTable from "@/components/panels/MonthOverridesTable";
import SettingsPanel from "@/components/panels/SettingsPanel";
import Timeline from "@/components/timeline/Timeline";
import { simulate } from "@/lib/engine/simulate";
import { startPersistence } from "@/lib/state/persist";
import { activeScenario, previewScenario } from "@/lib/state/reducer";
import { store, useAppState } from "@/lib/state/store";

export default function AppShell() {
  const status = useAppState((s) => s.status);
  const scenario = useAppState(activeScenario);
  const dragPreview = useAppState((s) => s.ui.dragPreview);
  const viewRange = useAppState((s) => s.ui.viewRange);
  // The projection is never stored: recomputed from the scenario (with the drag preview swapped in).
  const projection = useMemo(() => (scenario ? simulate(previewScenario(scenario, dragPreview)) : null), [scenario, dragPreview]);

  // IndexedDB is only touched here, after hydration.
  useEffect(() => startPersistence(store).stop, []);

  if (status === "loading" || !scenario || !projection) {
    return (
      <main className="flex flex-1 items-center justify-center text-muted" aria-busy="true">
        Loading…
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col">
      {/* Toolbar slot */}
      <header className="flex items-center justify-between border-b border-border bg-surface px-4 py-2.5">
        <h1 className="text-base font-semibold">Rolling Product</h1>
        <span className="text-sm text-muted">{scenario.name ?? "Unnamed scenario"}</span>
      </header>

      {/* Timeline: full width, no side margins */}
      <section className="border-b border-border">
        <Timeline projection={projection} viewRange={viewRange} />
      </section>

      <div className="flex flex-col gap-4 p-4">
        <SettingsPanel scenario={scenario} />
        {/* Detail panel */}
        <section className="rounded-lg border border-border bg-surface p-4">
          <MonthOverridesTable scenario={scenario} monthly={projection.monthly} />
        </section>
      </div>
    </main>
  );
}
