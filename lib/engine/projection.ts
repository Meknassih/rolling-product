// Projection outputs built from the daily loop: monthly rows, events, summary.
// Pure, never throws. See docs/domain-model.md → Projection output, Target reachability.
import { firstOfMonth, isFirstOfMonth, monthKey, monthKeysBetween } from "./dates";
import { chargesFor, sanitizeSettings, sanitizeStockLot, type MonthOverrides } from "./derive";
import type {
  ContainerEvent,
  DailySimulation,
  MonthlyRow,
  Projection,
  ProjectionSummary,
  Scenario,
  Settings,
  StockEvent,
  StockLot,
  TimeToTarget,
} from "./types";

const EPS = 1e-9;

function overridesOf(scenario: Scenario): MonthOverrides {
  return scenario?.monthOverrides && typeof scenario.monthOverrides === "object" ? scenario.monthOverrides : {};
}

// ---------------------------------------------------------------------------
// Monthly rows

/** One row per calendar month touched by the simulation. Partial first/last months only cover simulated days. */
export function buildMonthlyRows(sim: DailySimulation, settings: Settings, overrides: MonthOverrides): MonthlyRow[] {
  const s = sanitizeSettings(settings);
  const rows: MonthlyRow[] = [];
  let row: MonthlyRow | null = null;

  for (const p of sim.daily) {
    const month = monthKey(p.day);
    if (!row || row.month !== month) {
      row = {
        month,
        cashIn: 0,
        cashOut: 0,
        charges: 0,
        netCashFlow: 0,
        vsTarget: 0,
        cartonsSold: 0,
        lostCartons: 0,
        minBalance: p.balance,
        maxCapitalTied: p.capitalTied,
      };
      rows.push(row);
    }
    // Daily cashOut already includes the charges debited on the 1st.
    if (isFirstOfMonth(p.day)) row.charges += chargesFor(month, s, overrides);
    row.cashIn += p.cashIn;
    row.cashOut += p.cashOut;
    row.cartonsSold += p.sold;
    row.lostCartons += p.lost;
    if (p.balance < row.minBalance) row.minBalance = p.balance;
    if (p.capitalTied > row.maxCapitalTied) row.maxCapitalTied = p.capitalTied;
  }

  for (const r of rows) {
    r.netCashFlow = r.cashIn - r.cashOut;
    r.vsTarget = r.netCashFlow - s.targetMonthlyCashFlow;
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Events

/** Order, payments, departure and arrival of every valid container, sorted by day (stable). */
export function buildContainerEvents(sim: DailySimulation): ContainerEvent[] {
  const events: ContainerEvent[] = [];
  for (const dc of sim.derived) {
    const id = dc.container.id;
    const p = dc.payments;
    events.push(
      { type: "order", containerId: id, day: dc.orderDay },
      { type: "deposit", containerId: id, day: p.deposit.day, amount: p.deposit.amount },
      { type: "departure", containerId: id, day: dc.departureDay },
      { type: "balance", containerId: id, day: p.balance.day, amount: p.balance.amount },
      { type: "arrival", containerId: id, day: dc.arrivalDay },
      { type: "freight", containerId: id, day: p.freight.day, amount: p.freight.amount },
      { type: "duty", containerId: id, day: p.duty.day, amount: p.duty.amount },
    );
  }
  return events.sort((a, b) => a.day - b.day);
}

type StockState = "ok" | "low" | "out";

/**
 * `stockout` when stock reaches 0 while there is demand, `lowStock` when stock drops below the
 * safety threshold. Emitted only when the state changes. Once out, stock at 0 stays "out" even on
 * days without demand, so a 0-rate month doesn't make the same stock-out fire twice.
 */
export function buildStockEvents(sim: DailySimulation): StockEvent[] {
  const events: StockEvent[] = [];
  let prev: StockState = "ok";
  for (const p of sim.daily) {
    const demand = p.sold + p.lost;
    let state: StockState;
    if (p.stock <= EPS && (demand > EPS || prev === "out")) state = "out";
    else if (p.stock < sim.safetyStock - EPS) state = "low";
    else state = "ok";

    if (state !== prev && state !== "ok") {
      events.push({ type: state === "out" ? "stockout" : "lowStock", day: p.day, stock: p.stock });
    }
    prev = state;
  }
  return events;
}

// ---------------------------------------------------------------------------
// Summary

/**
 * First month whose net cash flow reaches the target. A partial start month (startDate after
 * the 1st) is shown in the rows but never counts (**Decided**). `monthsFromStart` is the row
 * index: the start month is 0.
 */
export function findTimeToTarget(rows: MonthlyRow[], startDay: number, target: number): TimeToTarget | null {
  const skipFirst = firstOfMonth(startDay) !== startDay;
  for (let i = skipFirst ? 1 : 0; i < rows.length; i++) {
    if (rows[i].netCashFlow >= target) return { month: rows[i].month, monthsFromStart: i };
  }
  return null;
}

interface MarginSource {
  cartons: number;
  margin: number;
}

/**
 * Weighted (by cartons) average margin per carton: valid containers, else the initial stock lots,
 * else the container template. null when there is nothing to average.
 */
export function averageMarginPerCarton(sim: DailySimulation, settings: Settings, initialStock: StockLot[]): number | null {
  const weighted = (xs: MarginSource[]): number | null => {
    let cartons = 0;
    let total = 0;
    for (const x of xs) {
      if (x.cartons <= EPS) continue;
      cartons += x.cartons;
      total += x.cartons * x.margin;
    }
    return cartons > EPS ? total / cartons : null;
  };

  const fromContainers = weighted(
    sim.derived.map((dc) => ({
      cartons: dc.container.cartons,
      margin: dc.container.salePricePerCarton - dc.landedCostPerCarton,
    })),
  );
  if (fromContainers !== null) return fromContainers;

  const lots = (Array.isArray(initialStock) ? initialStock : []).map(sanitizeStockLot);
  const fromLots = weighted(lots.map((l) => ({ cartons: l.cartons, margin: l.salePricePerCarton - l.landedCostPerCarton })));
  if (fromLots !== null) return fromLots;

  const s = sanitizeSettings(settings);
  const t = s.containerTemplate;
  if (t.cartons <= EPS) return null;
  const landed = (t.productCostUsd / s.fxRate + t.freightEur + t.dutyEur) / t.cartons;
  return t.salePricePerCarton - landed;
}

/** Cartons/week needed on average to reach the target, or "unreachable" when the margin is ≤ 0. */
export function requiredCartonsPerWeek(
  sim: DailySimulation,
  settings: Settings,
  overrides: MonthOverrides,
  initialStock: StockLot[],
): number | "unreachable" {
  const s = sanitizeSettings(settings);
  const margin = averageMarginPerCarton(sim, s, initialStock);
  if (margin === null || !(margin > EPS)) return "unreachable";
  const months = monthKeysBetween(sim.startDay, sim.endDay);
  const avgCharges = months.reduce((acc, m) => acc + chargesFor(m, s, overrides), 0) / Math.max(1, months.length);
  return ((s.targetMonthlyCashFlow + avgCharges) / margin) * (12 / 52);
}

export function buildSummary(
  sim: DailySimulation,
  rows: MonthlyRow[],
  settings: Settings,
  overrides: MonthOverrides,
  initialStock: StockLot[],
): ProjectionSummary {
  const s = sanitizeSettings(settings);
  const first = sim.daily[0];
  const minBalance = { value: first?.balance ?? s.startingCash, day: sim.startDay };
  const peakCapitalTied = { value: first?.capitalTied ?? 0, day: sim.startDay };
  for (const p of sim.daily) {
    if (p.balance < minBalance.value) {
      minBalance.value = p.balance;
      minBalance.day = p.day;
    }
    if (p.capitalTied > peakCapitalTied.value) {
      peakCapitalTied.value = p.capitalTied;
      peakCapitalTied.day = p.day;
    }
  }

  return {
    timeToTarget: findTimeToTarget(rows, sim.startDay, s.targetMonthlyCashFlow),
    minBalance,
    peakCapitalTied,
    requiredCartonsPerWeek: requiredCartonsPerWeek(sim, s, overrides, initialStock),
    lostCartons: sim.lostCartons,
    lostRevenue: sim.lostRevenue,
    receivablesAtEnd: sim.receivablesAtEnd,
  };
}

/** Full projection from the output of the daily loop. */
export function buildProjection(scenario: Scenario, sim: DailySimulation): Projection {
  const settings = sanitizeSettings(scenario?.settings ?? {});
  const overrides = overridesOf(scenario);
  const initialStock = Array.isArray(scenario?.initialStock) ? scenario.initialStock : [];
  const monthly = buildMonthlyRows(sim, settings, overrides);
  return {
    startDay: sim.startDay,
    endDay: sim.endDay,
    safetyStock: sim.safetyStock,
    daily: sim.daily,
    monthly,
    containerEvents: buildContainerEvents(sim),
    stockEvents: buildStockEvents(sim),
    summary: buildSummary(sim, monthly, settings, overrides, initialStock),
  };
}
