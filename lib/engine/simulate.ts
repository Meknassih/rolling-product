// Daily simulation loop. Pure, never throws. See docs/domain-model.md → Daily simulation.
import { horizonEndDay, isFirstOfMonth, monthKey, parseIso } from "./dates";
import {
  cartonsPerWeek,
  chargesFor,
  deriveContainer,
  sanitizeSettings,
  sanitizeStockLot,
  type MonthOverrides,
} from "./derive";
import { buildProjection } from "./projection";
import type { DailyPoint, DailySimulation, DerivedContainer, Projection, Scenario } from "./types";

/** Below this, carton and money residues from float arithmetic are treated as 0. */
const EPS = 1e-9;
/** `capitalTied` is a running sum of + and − amounts; snap its drift to 0. */
const MONEY_EPS = 1e-6;

interface Lot {
  remaining: number;
  salePricePerCarton: number;
}

export function simulateDaily(scenario: Scenario): DailySimulation {
  const s = sanitizeSettings(scenario?.settings ?? {});
  const overrides: MonthOverrides =
    scenario?.monthOverrides && typeof scenario.monthOverrides === "object" ? scenario.monthOverrides : {};
  const containers = Array.isArray(scenario?.containers) ? scenario.containers : [];
  const initialStock = Array.isArray(scenario?.initialStock) ? scenario.initialStock : [];

  // sanitizeSettings guarantees a valid start date.
  const startDay = parseIso(s.startDate) ?? 0;
  const endDay = horizonEndDay(startDay, s.horizonMonths);
  const n = endDay - startDay + 1;
  const templatePrice = s.containerTemplate.salePricePerCarton;
  const safetyStock = s.safetyStockWeeks * s.defaultCartonsPerWeek;

  // --- Index every event by day offset before the loop: O(days + events).
  const derived: DerivedContainer[] = [];
  const arrivals: Lot[][] = Array.from({ length: n }, () => []);
  const paymentsOut = new Float64Array(n);
  const capitalDelta = new Float64Array(n + 1);
  const cashInAt = new Float64Array(n);

  for (const raw of containers) {
    const dc = deriveContainer(raw, s);
    if (!dc.valid) continue;
    derived.push(dc);

    // Arrivals before startDate are part of the initial stock; after endDay they never happen.
    const arrivalOffset = dc.arrivalDay - startDay;
    if (arrivalOffset >= 0 && arrivalOffset < n) {
      arrivals[arrivalOffset].push({
        remaining: dc.container.cartons,
        salePricePerCarton: dc.container.salePricePerCarton,
      });
    }

    for (const p of Object.values(dc.payments)) {
      // Payments before startDate are already in startingCash.
      const offset = p.day - startDay;
      if (offset >= 0 && offset < n) paymentsOut[offset] += p.amount;

      // Capital tied: from the payment day (or day 0 if paid earlier) until the day before arrival.
      if (p.day < dc.arrivalDay && dc.arrivalDay > startDay) {
        const from = Math.max(offset, 0);
        if (from < n) {
          capitalDelta[from] += p.amount;
          capitalDelta[Math.min(arrivalOffset, n)] -= p.amount;
        }
      }
    }
  }

  // --- FIFO queue. Initial stock first, in array order, then arrivals in scenario order.
  const queue: Lot[] = [];
  let head = 0;
  let stock = 0;
  for (const raw of initialStock) {
    const lot = sanitizeStockLot(raw);
    if (lot.cartons > EPS) {
      queue.push({ remaining: lot.cartons, salePricePerCarton: lot.salePricePerCarton });
      stock += lot.cartons;
    }
  }

  const daily: DailyPoint[] = new Array(n);
  let balance = s.startingCash;
  let capitalTied = 0;
  let dailyDemand = 0;
  let lostCartons = 0;
  let lostRevenue = 0;
  let receivablesAtEnd = 0;

  for (let i = 0; i < n; i++) {
    const day = startDay + i;
    const firstOfMonth = isFirstOfMonth(day);
    let cashOut = 0;

    // 1. Arrivals.
    for (const lot of arrivals[i]) {
      queue.push(lot);
      stock += lot.remaining;
    }

    // 2. Charges, only on a 1st inside the simulation.
    if (firstOfMonth || i === 0) {
      const month = monthKey(day);
      dailyDemand = cartonsPerWeek(month, s, overrides) / 7;
      if (firstOfMonth) cashOut += chargesFor(month, s, overrides);
    }

    // 3. Supplier and logistics payments.
    cashOut += paymentsOut[i];

    // 4. Sales, FIFO. Revenue is collected customerPaymentDays later.
    let toSell = dailyDemand;
    let sold = 0;
    let revenue = 0;
    while (toSell > EPS && head < queue.length) {
      const lot = queue[head];
      const take = Math.min(toSell, lot.remaining);
      lot.remaining -= take;
      toSell -= take;
      sold += take;
      revenue += take * lot.salePricePerCarton;
      if (lot.remaining <= EPS) head++;
    }
    stock = head < queue.length ? Math.max(0, stock - sold) : 0;
    if (revenue > 0) {
      const at = i + s.customerPaymentDays;
      if (at < n) cashInAt[at] += revenue;
      else receivablesAtEnd += revenue;
    }

    // 5. Lost sales: unmet demand, valued at the template sale price.
    const lost = toSell > EPS ? toSell : 0;
    lostCartons += lost;
    lostRevenue += lost * templatePrice;

    // 6. Record the day. Cash-ins are read after sales so a 0-day payment term lands the same day.
    const cashIn = cashInAt[i];
    balance += cashIn - cashOut;
    capitalTied += capitalDelta[i];
    if (Math.abs(capitalTied) < MONEY_EPS) capitalTied = 0;

    daily[i] = { day, balance, stock, capitalTied, cashIn, cashOut, sold, lost };
  }

  return { startDay, endDay, safetyStock, daily, derived, lostCartons, lostRevenue, receivablesAtEnd };
}

/** Full projection: daily series, monthly rows, events and summary. */
export function simulate(scenario: Scenario): Projection {
  return buildProjection(scenario, simulateDaily(scenario));
}
