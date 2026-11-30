// Wires the store to IndexedDB: startup load, debounced saves, deletes, the active id, wipe.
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

interface Session {
  /** Stops listening. `flush: false` drops pending saves (used by wipe). */
  stop(flush: boolean): void;
  flush(): Promise<void>;
}

/** Only one persistence session runs at a time. */
let session: Session | null = null;

function saveAll(state: AppState) {
  state.scenarios.forEach((s) => db.saveScenario(s).catch(logError));
  if (state.activeId) db.setActiveId(state.activeId).catch(logError);
}

function createSession(store: Store): Session {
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

  if (prev.status === "ready") {
    // Restarted after a wipe: the store already holds the data to keep.
    saveAll(prev);
  } else {
    db.loadAll()
      .then(({ scenarios, activeId, skipped }) => {
        if (stopped) return;
        store.dispatch({ type: "init", scenarios, activeId, skipped });
        const state = store.getState();
        prev = state;
        // First run: save the default scenario and the active id.
        if (scenarios.length === 0) saveAll(state);
        else if (activeId !== state.activeId) db.setActiveId(state.activeId).catch(logError);
      })
      .catch((e) => {
        logError(e);
        if (!stopped) store.dispatch({ type: "init", scenarios: [], activeId: null });
      });
  }

  const onHide = () => void flush();
  window.addEventListener("pagehide", onHide);

  return {
    stop(doFlush) {
      if (stopped) return;
      stopped = true;
      unsubscribe();
      window.removeEventListener("pagehide", onHide);
      if (doFlush) void flush();
      else {
        if (timer) clearTimeout(timer);
        pending.clear();
      }
    },
    flush,
  };
}

/** Loads the stored data into the store, then saves every later change. Returns a cleanup function. */
export function startPersistence(store: Store): () => void {
  session?.stop(true);
  const s = createSession(store);
  session = s;
  return () => {
    s.stop(true);
    if (session === s) session = null;
  };
}

/**
 * Wipe all data: drop pending saves, close the connection, delete the database, then reset the
 * store to one empty default scenario and save it.
 */
export async function wipeAll(store: Store): Promise<void> {
  const running = session !== null;
  session?.stop(false);
  session = null;
  try {
    await db.wipe();
  } finally {
    store.dispatch({ type: "reset" });
    if (running) session = createSession(store);
  }
}
