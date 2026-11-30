// Zod schemas for stored and imported data. See docs/architecture.md → Storage.
// They apply the input rules from docs/domain-model.md; the engine still clamps on its own.
import { z } from "zod";
import { isValidIso } from "@/lib/engine/dates";
import { MAX_HORIZON_MONTHS, MIN_HORIZON_MONTHS, SCHEMA_VERSION } from "@/lib/engine/defaults";
import type { Scenario } from "@/lib/engine/types";

export { SCHEMA_VERSION };

const isoDate = z.string().refine(isValidIso, { message: "Expected a valid YYYY-MM-DD date" });
const monthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "Expected a YYYY-MM month" });
const amount = z.number().nonnegative();
const leadDays = z.number().int().nonnegative();
const offsetDays = z.number().int();
const fxRate = z.number().positive();
const fraction = z.number().min(0).max(1);

export const containerTemplateSchema = z.object({
  cartons: amount,
  productCostUsd: amount,
  freightEur: amount,
  dutyEur: amount,
  salePricePerCarton: amount,
});

export const settingsSchema = z.object({
  startDate: isoDate,
  horizonMonths: z.number().int().min(MIN_HORIZON_MONTHS).max(MAX_HORIZON_MONTHS),
  startingCash: amount,
  targetMonthlyCashFlow: amount,
  defaultMonthlyCharges: amount,
  defaultCartonsPerWeek: amount,
  fxRate,
  safetyStockWeeks: amount,
  customerPaymentDays: leadDays,
  productionDays: leadDays,
  transitDays: leadDays,
  depositPct: fraction,
  depositOffsetDays: offsetDays,
  balanceOffsetDays: offsetDays,
  freightOffsetDays: offsetDays,
  dutyOffsetDays: offsetDays,
  containerTemplate: containerTemplateSchema,
});

export const containerSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  orderDate: isoDate,
  cartons: z.number().positive(),
  productCostUsd: amount,
  fxRate: fxRate.optional(),
  freightEur: amount,
  dutyEur: amount,
  salePricePerCarton: amount,
  productionDays: leadDays.optional(),
  transitDays: leadDays.optional(),
  depositPct: fraction.optional(),
  depositOffsetDays: offsetDays.optional(),
  balanceOffsetDays: offsetDays.optional(),
  freightOffsetDays: offsetDays.optional(),
  dutyOffsetDays: offsetDays.optional(),
  autoPlanned: z.boolean(),
  isLate: z.boolean(),
});

export const monthOverrideSchema = z.object({
  charges: amount.optional(),
  cartonsPerWeek: amount.optional(),
});

export const stockLotSchema = z.object({
  cartons: amount,
  salePricePerCarton: amount,
  landedCostPerCarton: amount,
});

export const scenarioSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional(),
  schemaVersion: z.literal(SCHEMA_VERSION),
  createdAt: z.string(),
  updatedAt: z.string(),
  settings: settingsSchema,
  containers: z.array(containerSchema),
  monthOverrides: z.record(monthKey, monthOverrideSchema),
  initialStock: z.array(stockLotSchema),
});

/**
 * Brings a stored or imported scenario up to the current schema version. Identity for v1.
 * A missing `schemaVersion` is treated as v1.
 */
export function migrate(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as Record<string, unknown>;
  if (r.schemaVersion === undefined) return { ...r, schemaVersion: 1 };
  return r;
}

export interface FieldError {
  /** Dotted path, e.g. `containers.2.cartons`. */
  path: string;
  message: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; errors: FieldError[] };

export function toFieldErrors(error: z.ZodError, prefix = ""): FieldError[] {
  return error.issues.map((i) => ({
    path: [prefix, ...i.path.map(String)].filter(Boolean).join("."),
    message: i.message,
  }));
}

/** Migrates then validates one scenario. */
export function parseScenario(raw: unknown): ParseResult<Scenario> {
  const r = scenarioSchema.safeParse(migrate(raw));
  return r.success ? { ok: true, value: r.data as Scenario } : { ok: false, errors: toFieldErrors(r.error) };
}
