// IndexedDB access via `idb`. Only call from effects and event handlers, never during render.
import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Scenario } from "@/lib/engine/types";
import { parseScenario } from "./schema";

export const DB_NAME = "rolling-product";
const DB_VERSION = 1;
const ACTIVE_KEY = "activeScenarioId";

interface RollingProductDB extends DBSchema {
  scenarios: { key: string; value: Scenario };
  meta: { key: string; value: string };
}

let dbPromise: Promise<IDBPDatabase<RollingProductDB>> | null = null;

function db(): Promise<IDBPDatabase<RollingProductDB>> {
  dbPromise ??= openDB<RollingProductDB>(DB_NAME, DB_VERSION, {
    upgrade(database) {
      if (!database.objectStoreNames.contains("scenarios")) database.createObjectStore("scenarios", { keyPath: "id" });
      if (!database.objectStoreNames.contains("meta")) database.createObjectStore("meta");
    },
  });
  return dbPromise;
}

export interface LoadResult {
  scenarios: Scenario[];
  activeId: string | null;
  /** Stored records that failed validation and were skipped. */
  skipped: number;
}

/** Reads every scenario (migrated and validated) and the active scenario id. */
export async function loadAll(): Promise<LoadResult> {
  const d = await db();
  const [raw, activeId] = await Promise.all([d.getAll("scenarios"), d.get("meta", ACTIVE_KEY)]);
  const scenarios: Scenario[] = [];
  let skipped = 0;
  for (const r of raw) {
    const parsed = parseScenario(r);
    if (parsed.ok) scenarios.push(parsed.value);
    else skipped++;
  }
  scenarios.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return { scenarios, activeId: activeId ?? null, skipped };
}

export async function saveScenario(scenario: Scenario): Promise<void> {
  await (await db()).put("scenarios", scenario);
}

export async function deleteScenario(id: string): Promise<void> {
  await (await db()).delete("scenarios", id);
}

export async function setActiveId(id: string): Promise<void> {
  await (await db()).put("meta", id, ACTIVE_KEY);
}

/** Closes the connection and deletes the whole database. */
export async function wipe(): Promise<void> {
  if (dbPromise) {
    const d = await dbPromise.catch(() => null);
    d?.close();
    dbPromise = null;
  }
  await deleteDB(DB_NAME);
}
