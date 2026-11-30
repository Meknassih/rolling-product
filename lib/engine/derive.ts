// Input clamping and per-container derivations. Never throws.
// See docs/domain-model.md → Container, Input rules.
import { addDays, isValidIso, parseIso } from "./dates";
import {
  DEFAULT_CONTAINER_TEMPLATE,
  DEFAULT_SETTINGS,
  FALLBACK_START_DATE,
  MAX_HORIZON_MONTHS,
  MIN_HORIZON_MONTHS,
} from "./defaults";
import type {
  Container,
  ContainerTemplate,
  DerivedContainer,
  EffectiveContainer,
  MonthKey,
  MonthOverride,
  Settings,
  StockLot,
} from "./types";

// ---------------------------------------------------------------------------
// Clamping helpers. `x` is untrusted: it may be NaN, ±Infinity, null or not a number.

function finite(x: unknown): number | undefined {
  return typeof x === "number" && Number.isFinite(x) ? x : undefined;
}

/** Amounts, rates, cartons: ≥ 0. */
function nonNegative(x: unknown, fallback: number): number {
  const v = finite(x);
  return v === undefined ? fallback : Math.max(0, v);
}

/** Lead times: whole days ≥ 0. */
function wholeDays(x: unknown, fallback: number): number {
  const v = finite(x);
  return v === undefined ? fallback : Math.max(0, Math.round(v));
}

/** Payment offsets: whole days, may be negative. */
function offsetDays(x: unknown, fallback: number): number {
  const v = finite(x);
  return v === undefined ? fallback : Math.round(v);
}

/** Fractions: 0–1. */
function fraction(x: unknown, fallback: number): number {
  const v = finite(x);
  return v === undefined ? fallback : Math.min(1, Math.max(0, v));
}

/** Divisors such as the FX rate: > 0, otherwise the fallback. */
function positive(x: unknown, fallback: number): number {
  const v = finite(x);
  return v === undefined || v <= 0 ? fallback : v;
}

function integerInRange(x: unknown, min: number, max: number, fallback: number): number {
  const v = finite(x);
  return v === undefined ? fallback : Math.min(max, Math.max(min, Math.round(v)));
}

// ---------------------------------------------------------------------------
// Settings

export function sanitizeTemplate(template: Partial<ContainerTemplate> | undefined): ContainerTemplate {
  const t = template ?? {};
  const d = DEFAULT_CONTAINER_TEMPLATE;
  return {
    cartons: nonNegative(t.cartons, d.cartons),
    productCostUsd: nonNegative(t.productCostUsd, d.productCostUsd),
    freightEur: nonNegative(t.freightEur, d.freightEur),
    dutyEur: nonNegative(t.dutyEur, d.dutyEur),
    salePricePerCarton: nonNegative(t.salePricePerCarton, d.salePricePerCarton),
  };
}

/** Returns a copy of the settings with every value clamped to the input rules. */
export function sanitizeSettings(settings: Partial<Settings>): Settings {
  const s = settings ?? {};
  const d = DEFAULT_SETTINGS;
  return {
    startDate: isValidIso(s.startDate) ? s.startDate : FALLBACK_START_DATE,
    horizonMonths: integerInRange(s.horizonMonths, MIN_HORIZON_MONTHS, MAX_HORIZON_MONTHS, d.horizonMonths),
    startingCash: nonNegative(s.startingCash, d.startingCash),
    targetMonthlyCashFlow: nonNegative(s.targetMonthlyCashFlow, d.targetMonthlyCashFlow),
    defaultMonthlyCharges: nonNegative(s.defaultMonthlyCharges, d.defaultMonthlyCharges),
    defaultCartonsPerWeek: nonNegative(s.defaultCartonsPerWeek, d.defaultCartonsPerWeek),
    fxRate: positive(s.fxRate, d.fxRate),
    safetyStockWeeks: nonNegative(s.safetyStockWeeks, d.safetyStockWeeks),
    customerPaymentDays: wholeDays(s.customerPaymentDays, d.customerPaymentDays),
    productionDays: wholeDays(s.productionDays, d.productionDays),
    transitDays: wholeDays(s.transitDays, d.transitDays),
    depositPct: fraction(s.depositPct, d.depositPct),
    depositOffsetDays: offsetDays(s.depositOffsetDays, d.depositOffsetDays),
    balanceOffsetDays: offsetDays(s.balanceOffsetDays, d.balanceOffsetDays),
    freightOffsetDays: offsetDays(s.freightOffsetDays, d.freightOffsetDays),
    dutyOffsetDays: offsetDays(s.dutyOffsetDays, d.dutyOffsetDays),
    containerTemplate: sanitizeTemplate(s.containerTemplate),
  };
}

/** Safety stock threshold in cartons. One fixed value: month overrides don't change it. */
export function safetyStock(settings: Settings): number {
  const s = sanitizeSettings(settings);
  return s.safetyStockWeeks * s.defaultCartonsPerWeek;
}

export function sanitizeStockLot(lot: Partial<StockLot>): StockLot {
  const l = lot ?? {};
  return {
    cartons: nonNegative(l.cartons, 0),
    salePricePerCarton: nonNegative(l.salePricePerCarton, 0),
    landedCostPerCarton: nonNegative(l.landedCostPerCarton, 0),
  };
}

// ---------------------------------------------------------------------------
// Month overrides

export type MonthOverrides = Record<MonthKey, MonthOverride>;

/** Sales rate for a month: the override if valid, otherwise the settings default. */
export function cartonsPerWeek(month: MonthKey, settings: Settings, overrides: MonthOverrides = {}): number {
  const fallback = nonNegative(settings?.defaultCartonsPerWeek, 0);
  return nonNegative(overrides?.[month]?.cartonsPerWeek, fallback);
}

/** Charges debited on the 1st of a month: the override if valid, otherwise the settings default. */
export function chargesFor(month: MonthKey, settings: Settings, overrides: MonthOverrides = {}): number {
  const fallback = nonNegative(settings?.defaultMonthlyCharges, 0);
  return nonNegative(overrides?.[month]?.charges, fallback);
}

// ---------------------------------------------------------------------------
// Containers

/** Resolves every container override against the settings and clamps all values. */
export function effectiveContainer(container: Container, settings: Settings): EffectiveContainer {
  const s = sanitizeSettings(settings);
  const c = container ?? ({} as Container);
  return {
    id: c.id ?? "",
    label: c.label ?? "",
    orderDate: c.orderDate ?? "",
    cartons: nonNegative(c.cartons, 0),
    productCostUsd: nonNegative(c.productCostUsd, 0),
    fxRate: positive(c.fxRate, s.fxRate),
    freightEur: nonNegative(c.freightEur, 0),
    dutyEur: nonNegative(c.dutyEur, 0),
    salePricePerCarton: nonNegative(c.salePricePerCarton, 0),
    productionDays: wholeDays(c.productionDays, s.productionDays),
    transitDays: wholeDays(c.transitDays, s.transitDays),
    depositPct: fraction(c.depositPct, s.depositPct),
    depositOffsetDays: offsetDays(c.depositOffsetDays, s.depositOffsetDays),
    balanceOffsetDays: offsetDays(c.balanceOffsetDays, s.balanceOffsetDays),
    freightOffsetDays: offsetDays(c.freightOffsetDays, s.freightOffsetDays),
    dutyOffsetDays: offsetDays(c.dutyOffsetDays, s.dutyOffsetDays),
    autoPlanned: c.autoPlanned === true,
    isLate: c.isLate === true,
  };
}

/** Dates, payments (EUR) and landed cost of a container. */
export function deriveContainer(container: Container, settings: Settings): DerivedContainer {
  const c = effectiveContainer(container, settings);
  const parsed = parseIso(c.orderDate);
  const orderDay = parsed ?? 0;
  const departureDay = addDays(orderDay, c.productionDays);
  const arrivalDay = addDays(departureDay, c.transitDays);
  const productCostEur = c.productCostUsd / c.fxRate;

  return {
    container: c,
    valid: parsed !== null && c.cartons > 0,
    orderDay,
    departureDay,
    arrivalDay,
    payments: {
      deposit: { day: addDays(orderDay, c.depositOffsetDays), amount: productCostEur * c.depositPct },
      balance: { day: addDays(departureDay, c.balanceOffsetDays), amount: productCostEur * (1 - c.depositPct) },
      freight: { day: addDays(arrivalDay, c.freightOffsetDays), amount: c.freightEur },
      duty: { day: addDays(arrivalDay, c.dutyOffsetDays), amount: c.dutyEur },
    },
    landedCostPerCarton: c.cartons > 0 ? (productCostEur + c.freightEur + c.dutyEur) / c.cartons : 0,
  };
}
