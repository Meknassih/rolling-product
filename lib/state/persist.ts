// Wires the store to IndexedDB: startup load, debounced saves, deletes and the active id.
// Only called from effects and event handlers.
import type { Scenario } from "@/lib/engine/types";
import * as db from "@/lib/storage/db";
import type { AppState } from "./reducer";
import type { Store } from "./store";

export const SAVE_DELAY_MS = 300;

/** What changed between two states, for persistence. Pure. */
export function diffForSave(prev: AppState, next: AppState): { changed: Scenario[]; deleted: string[]; activeChanged: boolean } {
  const before = new Map(prev.scenarios.map((s) => [s.id, s]));
  const changed = next.scenarios.filter((s) => before.get(s.id) !== s);
  const ids = new Set(next.scenarios.map((s) => s.id));
  const deleted = prev.scenarios.filter((s) => !ids.has(s.id)).map((s) => s.id);
  return { changed, deleted, activeChanged: prev.activeId !== next.activeId && next.activeId !== "" };
}

function logError(e: unknown) {
  console.error("[rolling-product] storage error", e);
}

/**
 * Loads the stored data into the store, then saves every later change.
 * Returns a cleanup function, and `flush` to write pending saves now.
 */
export function startPersistence(store: Store): { stop: () => void; flush: () => Promise<void> } {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const pending = new Map<string, Scenario>();
  let prev = store.getState();

  const flush = async () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const batch = [...pending.values()];
    pending.clear();
    await Promise.all(batch.map((s) => db.saveScenario(s))).catch(logError);
  };

  const unsubscribe = store.subscribe(() => {
    const next = store.getState();
    // Nothing is written until the stored data has been loaded.
    if (prev.status === "loading" || next.status === "loading") {
      prev = next;
      return;
    }
    const { changed, deleted, activeChanged } = diffForSave(prev, next);
    prev = next;
    for (const s of changed) pending.set(s.id, s);
    for (const id of deleted) {
      pending.delete(id);
      db.deleteScenario(id).catch(logError);
    }
    if (activeChanged) db.setActiveId(next.activeId).catch(logError);
    if (pending.size > 0) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void flush(), SAVE_DELAY_MS);
    }
  });

  db.loadAll()
    .then(({ scenarios, activeId }) => {
      if (stopped) return;
      store.dispatch({ type: "init", scenarios, activeId });
      const state = store.getState();
      prev = state;
      // First run: save the default scenario and the active id.
      if (scenarios.length === 0) state.scenarios.forEach((s) => db.saveScenario(s).catch(logError));
      if (activeId !== state.activeId) db.setActiveId(state.activeId).catch(logError);
    })
    .catch((e) => {
      logError(e);
      if (!stopped) store.dispatch({ type: "init", scenarios: [], activeId: null });
    });

  const onHide = () => void flush();
  window.addEventListener("pagehide", onHide);

  return {
    stop() {
      stopped = true;
      unsubscribe();
      window.removeEventListener("pagehide", onHide);
      void flush();
    },
    flush,
  };
}
