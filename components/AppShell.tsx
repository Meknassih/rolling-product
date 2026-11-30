"use client";

import { useEffect, useMemo } from "react";
import DetailPanel from "@/components/panels/DetailPanel";
import SettingsPanel from "@/components/panels/SettingsPanel";
import Toolbar from "@/components/panels/Toolbar";
import Timeline from "@/components/timeline/Timeline";
import { simulate } from "@/lib/engine/simulate";
import { startPersistence } from "@/lib/state/persist";
import { activeScenario, previewScenario } from "@/lib/state/reducer";
import { dispatch, store, useAppState } from "@/lib/state/store";

export default function AppShell() {
  const status = useAppState((s) => s.status);
  const scenarios = useAppState((s) => s.scenarios);
  const scenario = useAppState(activeScenario);
  const dragPreview = useAppState((s) => s.ui.dragPreview);
  const viewRange = useAppState((s) => s.ui.viewRange);
  const loadWarning = useAppState((s) => s.ui.loadWarning);
  // The projection is never stored: recomputed from the scenario (with the drag preview swapped in).
  const projection = useMemo(() => (scenario ? simulate(previewScenario(scenario, dragPreview)) : null), [scenario, dragPreview]);

  // IndexedDB is only touched here, after hydration.
  useEffect(() => startPersistence(store), []);

  if (status === "loading" || !scenario || !projection) {
    return (
      <main className="flex flex-1 items-center justify-center text-muted" aria-busy="true">
        Loading…
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col">
      <Toolbar scenarios={scenarios} scenario={scenario} projection={projection} viewRange={viewRange} />
      {loadWarning && (
        <div role="alert" className="flex items-center justify-between gap-3 border-b border-negative/40 bg-negative/10 px-4 py-2 text-sm text-negative">
          {loadWarning}
          <button type="button" className="text-xs underline" onClick={() => dispatch({ type: "dismissLoadWarning" })}>
            Dismiss
          </button>
        </div>
      )}

      {/* Timeline: full width, no side margins */}
      <section className="border-b border-border">
        <Timeline projection={projection} containers={scenario.containers} settings={scenario.settings} viewRange={viewRange} />
      </section>

      <div className="flex flex-col gap-4 p-4">
        <SettingsPanel scenario={scenario} />
        <DetailPanel scenario={scenario} projection={projection} />
      </div>
    </main>
  );
}
