// JSON export / import. Pure parts only; the download and file reading live in the UI.
// See docs/architecture.md → Import / export.
import { z } from "zod";
import type { IsoDate, Scenario } from "@/lib/engine/types";
import { parseScenario, SCHEMA_VERSION, toFieldErrors, type FieldError } from "./schema";

export const APP_ID = "rolling-product";

export interface ExportFile {
  app: typeof APP_ID;
  schemaVersion: number;
  exportedAt: string;
  scenarios: Scenario[];
}

export function buildExport(scenarios: Scenario[], now: string): ExportFile {
  return { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now, scenarios };
}

export function exportFileName(today: IsoDate): string {
  return `rolling-product-${today}.json`;
}

const fileSchema = z.object({
  app: z.literal(APP_ID),
  schemaVersion: z.number().int().min(1).max(SCHEMA_VERSION),
  exportedAt: z.string(),
  scenarios: z.array(z.unknown()),
});

export type ImportResult = { ok: true; scenarios: Scenario[] } | { ok: false; errors: FieldError[] };

export const IMPORTED_SUFFIX = "(imported)";

/**
 * Validates an export file. On success, returns the scenarios to **add**: new ids, and
 * "(imported)" appended to names already used. On any failure, returns every failing field
 * and nothing is imported.
 */
export function parseImport(text: string, existing: readonly Scenario[], newId: () => string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: [{ path: "(file)", message: "Not a valid JSON file" }] };
  }

  const file = fileSchema.safeParse(raw);
  if (!file.success) return { ok: false, errors: toFieldErrors(file.error) };

  const errors: FieldError[] = [];
  const parsed: Scenario[] = [];
  file.data.scenarios.forEach((s, i) => {
    const r = parseScenario(s);
    if (r.ok) parsed.push(r.value);
    else errors.push(...r.errors.map((e) => ({ ...e, path: `scenarios.${i}${e.path ? `.${e.path}` : ""}` })));
  });
  if (errors.length > 0) return { ok: false, errors };
  if (parsed.length === 0) return { ok: false, errors: [{ path: "scenarios", message: "The file has no scenarios" }] };

  const taken = new Set(existing.map((s) => s.name).filter((n): n is string => !!n));
  const scenarios = parsed.map((s) => {
    const next: Scenario = { ...s, id: newId() };
    if (s.name) {
      let name = s.name;
      while (taken.has(name)) name = `${name} ${IMPORTED_SUFFIX}`;
      next.name = name;
      taken.add(name);
    }
    return next;
  });
  return { ok: true, scenarios };
}
