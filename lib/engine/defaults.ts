// Default scenario and container labels. See docs/domain-model.md → Settings.
import type { Container, ContainerTemplate, IsoDate, Scenario, Settings } from "./types";

export const SCHEMA_VERSION = 1;
export const MAX_HORIZON_MONTHS = 36;
export const MIN_HORIZON_MONTHS = 1;

/** Used when no valid start date is available at all (zod blocks this earlier). */
export const FALLBACK_START_DATE: IsoDate = "1970-01-01";

export const DEFAULT_CONTAINER_TEMPLATE: ContainerTemplate = {
  cartons: 0,
  productCostUsd: 0,
  freightEur: 0,
  dutyEur: 0,
  salePricePerCarton: 0,
};

export const DEFAULT_SETTINGS: Omit<Settings, "startDate"> = {
  horizonMonths: 24,
  startingCash: 0,
  targetMonthlyCashFlow: 0,
  defaultMonthlyCharges: 0,
  defaultCartonsPerWeek: 0,
  fxRate: 1.08,
  safetyStockWeeks: 4,
  customerPaymentDays: 45,
  productionDays: 30,
  transitDays: 45,
  depositPct: 0.3,
  depositOffsetDays: 0,
  balanceOffsetDays: 0,
  freightOffsetDays: 0,
  dutyOffsetDays: 0,
  containerTemplate: DEFAULT_CONTAINER_TEMPLATE,
};

export function newId(): string {
  return globalThis.crypto.randomUUID();
}

/** One empty, unnamed scenario starting on `today`. */
export function createDefaultScenario(
  today: IsoDate,
  opts: { id?: string; now?: string } = {},
): Scenario {
  const now = opts.now ?? new Date().toISOString();
  return {
    id: opts.id ?? newId(),
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: {
      ...DEFAULT_SETTINGS,
      containerTemplate: { ...DEFAULT_CONTAINER_TEMPLATE },
      startDate: today,
    },
    containers: [],
    monthOverrides: {},
    initialStock: [],
  };
}

const LABEL_RE = /^C(\d+)$/;

/** Lowest unused `C<n>` label (n ≥ 1). Labels not shaped like `C<n>` are ignored. */
export function nextContainerLabel(containers: readonly Pick<Container, "label">[]): string {
  const used = new Set<number>();
  for (const c of containers) {
    const m = LABEL_RE.exec(c.label);
    if (m) used.add(Number(m[1]));
  }
  let n = 1;
  while (used.has(n)) n++;
  return `C${n}`;
}
