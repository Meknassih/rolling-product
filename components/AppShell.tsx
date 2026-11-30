"use client";

import { useEffect } from "react";
import { startPersistence } from "@/lib/state/persist";
import { activeScenario } from "@/lib/state/reducer";
import { store, useAppState } from "@/lib/state/store";

export default function AppShell() {
  const status = useAppState((s) => s.status);
  const scenario = useAppState(activeScenario);

  // IndexedDB is only touched here, after hydration.
  useEffect(() => startPersistence(store).stop, []);

  if (status === "loading" || !scenario) {
    return (
      <main className="flex flex-1 items-center justify-center text-muted" aria-busy="true">
        Loading…
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-4 p-6">
      <header className="flex items-center justify-between rounded-lg border border-border bg-surface px-4 py-3">
        <h1 className="text-lg font-semibold">Rolling Product</h1>
        <span className="text-sm text-muted">{scenario.name ?? "Unnamed scenario"}</span>
      </header>
      <section className="flex h-[50vh] items-center justify-center rounded-lg border border-border bg-surface text-muted">
        Timeline coming soon
      </section>
    </main>
  );
}
