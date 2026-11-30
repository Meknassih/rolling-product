// Domain and projection types. See docs/domain-model.md.

/** ISO calendar date `YYYY-MM-DD`. */
export type IsoDate = string;
/** Calendar month key `YYYY-MM`. */
export type MonthKey = string;
/** Integer number of days since 1970-01-01 (UTC). */
export type DayNumber = number;

export interface ContainerTemplate {
  cartons: number;
  /** Total product cost for the container, in USD. */
  productCostUsd: number;
  /** Total freight, EUR. */
  freightEur: number;
  /** Total duty, EUR. */
  dutyEur: number;
  /** EUR HT. */
  salePricePerCarton: number;
}

export interface Settings {
  startDate: IsoDate;
  /** 1–36. The last day (`startDate + horizonMonths` months) is included. */
  horizonMonths: number;
  startingCash: number;
  targetMonthlyCashFlow: number;
  defaultMonthlyCharges: number;
  defaultCartonsPerWeek: number;
  /** USD per 1 EUR. */
  fxRate: number;
  safetyStockWeeks: number;
  customerPaymentDays: number;
  productionDays: number;
  transitDays: number;
  /** Fraction 0–1 (the UI shows it as 0–100 %). */
  depositPct: number;
  /** Relative to the order. */
  depositOffsetDays: number;
  /** Relative to the departure. */
  balanceOffsetDays: number;
  /** Relative to the arrival. */
  freightOffsetDays: number;
  /** Relative to the arrival. */
  dutyOffsetDays: number;
  containerTemplate: ContainerTemplate;
}

export interface MonthOverride {
  charges?: number;
  cartonsPerWeek?: number;
}

export interface StockLot {
  cartons: number;
  salePricePerCarton: number;
  /** Used only for margin figures. */
  landedCostPerCarton: number;
}

/** Container fields that override the settings when set. */
export interface ContainerOverrides {
  fxRate?: number;
  productionDays?: number;
  transitDays?: number;
  /** Fraction 0–1. */
  depositPct?: number;
  depositOffsetDays?: number;
  balanceOffsetDays?: number;
  freightOffsetDays?: number;
  dutyOffsetDays?: number;
}

export interface Container extends ContainerTemplate, ContainerOverrides {
  id: string;
  label: string;
  /** The only stored absolute date. Every other date is derived. */
  orderDate: IsoDate;
  autoPlanned: boolean;
  /** Set only by auto-plan. Reset to false together with `autoPlanned`. */
  isLate: boolean;
}

export interface Scenario {
  id: string;
  name?: string;
  schemaVersion: number;
  /** ISO timestamp. */
  createdAt: string;
  /** ISO timestamp. */
  updatedAt: string;
  settings: Settings;
  containers: Container[];
  monthOverrides: Record<MonthKey, MonthOverride>;
  initialStock: StockLot[];
}

// ---------------------------------------------------------------------------
// Derived container

/** Container with every override resolved and every value clamped. */
export interface EffectiveContainer {
  id: string;
  label: string;
  orderDate: IsoDate;
  cartons: number;
  productCostUsd: number;
  fxRate: number;
  freightEur: number;
  dutyEur: number;
  salePricePerCarton: number;
  productionDays: number;
  transitDays: number;
  depositPct: number;
  depositOffsetDays: number;
  balanceOffsetDays: number;
  freightOffsetDays: number;
  dutyOffsetDays: number;
  autoPlanned: boolean;
  isLate: boolean;
}

export type PaymentType = "deposit" | "balance" | "freight" | "duty";

export interface Payment {
  day: DayNumber;
  /** EUR. */
  amount: number;
}

export interface DerivedContainer {
  container: EffectiveContainer;
  /**
   * False when the container can't be simulated (cartons ≤ 0 or an
   * unparseable order date). The engine ignores invalid containers.
   */
  valid: boolean;
  /** NaN-free day numbers; all 0 when the order date is unparseable. */
  orderDay: DayNumber;
  departureDay: DayNumber;
  arrivalDay: DayNumber;
  payments: Record<PaymentType, Payment>;
  /** EUR per carton; 0 when cartons ≤ 0. */
  landedCostPerCarton: number;
}

// ---------------------------------------------------------------------------
// Projection

export interface DailyPoint {
  day: DayNumber;
  balance: number;
  stock: number;
  capitalTied: number;
  cashIn: number;
  cashOut: number;
  sold: number;
  lost: number;
}

export interface MonthlyRow {
  month: MonthKey;
  cashIn: number;
  cashOut: number;
  charges: number;
  /** cashIn − cashOut, charges included. */
  netCashFlow: number;
  /** netCashFlow − targetMonthlyCashFlow. */
  vsTarget: number;
  cartonsSold: number;
  lostCartons: number;
  minBalance: number;
  maxCapitalTied: number;
}

export type ContainerEventType =
  | "order"
  | "deposit"
  | "departure"
  | "balance"
  | "freight"
  | "duty"
  | "arrival";

export interface ContainerEvent {
  type: ContainerEventType;
  containerId: string;
  day: DayNumber;
  /** EUR, for payment events. */
  amount?: number;
}

export type StockEventType = "stockout" | "lowStock";

export interface StockEvent {
  type: StockEventType;
  day: DayNumber;
  /** Cartons in stock at the end of that day. */
  stock: number;
}

export interface TimeToTarget {
  month: MonthKey;
  monthsFromStart: number;
}

export interface ProjectionSummary {
  /** null = target not reached within the horizon. */
  timeToTarget: TimeToTarget | null;
  minBalance: { value: number; day: DayNumber };
  peakCapitalTied: { value: number; day: DayNumber };
  requiredCartonsPerWeek: number | "unreachable";
  lostCartons: number;
  lostRevenue: number;
  /** Cash-ins dated after the horizon, dropped from the projection. */
  receivablesAtEnd: number;
}

export interface Projection {
  startDay: DayNumber;
  /** Last simulated day, included. */
  endDay: DayNumber;
  /** Safety stock threshold in cartons. */
  safetyStock: number;
  daily: DailyPoint[];
  monthly: MonthlyRow[];
  containerEvents: ContainerEvent[];
  stockEvents: StockEvent[];
  summary: ProjectionSummary;
}

/** Output of the daily loop (`simulateDaily`). Sprint 3 builds the full `Projection` from it. */
export interface DailySimulation {
  startDay: DayNumber;
  /** Last simulated day, included. */
  endDay: DayNumber;
  /** Safety stock threshold in cartons. */
  safetyStock: number;
  /** One point per day; `daily[i].day === startDay + i`. */
  daily: DailyPoint[];
  /** Valid containers (simulated), in the scenario order. */
  derived: DerivedContainer[];
  lostCartons: number;
  /** Lost cartons valued at the container template sale price. */
  lostRevenue: number;
  /** Cash-ins dated after the horizon, dropped from the projection. */
  receivablesAtEnd: number;
}
