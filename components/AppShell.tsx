"use client";

import { useEffect, useMemo } from "react";
import MonthOverridesTable from "@/components/panels/MonthOverridesTable";
import SettingsPanel from "@/components/panels/SettingsPanel";
import { simulate } from "@/lib/engine/simulate";
import type { Projection } from "@/lib/engine/types";
import { formatCartons, formatDay, formatEur, formatNumber, formatTimeToTarget } from "@/lib/format";
import { startPersistence } from "@/lib/state/persist";
import { activeScenario } from "@/lib/state/reducer";
import { store, useAppState } from "@/lib/state/store";

// TEMPORARY (sprint 6): summary numbers until the timeline lands in sprint 7.
function DebugSummary({ projection }: { projection: Projection }) {
  const s = projection.summary;
  const req = s.requiredCartonsPerWeek;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-dashed border-border p-3 text-xs md:grid-cols-4" data-testid="debug-summary">
      <dt className="text-muted">Time to target</dt>
      <dd>{formatTimeToTarget(s.timeToTarget)}</dd>
      <dt className="text-muted">Min balance</dt>
      <dd>
        {formatEur(s.minBalance.value)} · {formatDay(s.minBalance.day)}
      </dd>
      <dt className="text-muted">Peak capital tied</dt>
      <dd>{formatEur(s.peakCapitalTied.value)}</dd>
      <dt className="text-muted">Required ctn/wk</dt>
      <dd>{req === "unreachable" ? "Unreachable" : formatNumber(req)}</dd>
      <dt className="text-muted">Lost sales</dt>
      <dd>
        {formatCartons(s.lostCartons)} ctn · {formatEur(s.lostRevenue)}
      </dd>
      <dt className="text-muted">Receivables at end</dt>
      <dd>{formatEur(s.receivablesAtEnd)}</dd>
    </dl>
  );
}

export default function AppShell() {
  const status = useAppState((s) => s.status);
  const scenario = useAppState(activeScenario);
  const projection = useMemo(() => (scenario ? simulate(scenario) : null), [scenario]);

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

      {/* Timeline slot: full width, no side margins */}
      <section className="flex h-[50vh] items-center justify-center border-b border-border bg-surface text-muted">
        Timeline coming soon
      </section>

      <div className="flex flex-col gap-4 p-4">
        <SettingsPanel scenario={scenario} />
        {/* Detail panel */}
        <section className="rounded-lg border border-border bg-surface p-4">
          <MonthOverridesTable scenario={scenario} monthly={projection.monthly} />
        </section>
        <DebugSummary projection={projection} />
      </div>
    </main>
  );
}
