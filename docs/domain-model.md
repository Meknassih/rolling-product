# Domain model & simulation

The engine turns one **scenario** (settings + containers + monthly overrides) into a day-by-day projection of stock and cash. Everything in the UI comes from that projection.

## Decided (overrides the original brief)

| Topic | Decision |
|---|---|
| Sales rate | **Global** cartons/week, with optional **per-month overrides**. Containers carry no sales rate. |
| Stock | One **shared stock pool**, sold **FIFO** across containers. |
| Revenue | Sale price per carton (EUR HT), set per container. |
| Charges | A single **"monthly charges"** amount per month, always debited on the **1st**. There are no variable charges. |
| Profit | **Raw monthly net cash flow** (cash in − cash out in the calendar month), compared to the target. There is no P&L view and no rolling average. |
| VAT | All amounts are **HT** and VAT is ignored. Import VAT is self-assessed (autoliquidée) on the CA3, so it has no cash effect. |
| Currency | Only the product cost is in **USD**. Freight, duty, sale price and charges are in EUR. |
| Delivery date | Derived from the order date plus lead times. It is never stored directly. |

## Units & conventions
- Dates are ISO `YYYY-MM-DD` strings in storage. The engine converts them to integer **day numbers** (UTC) so DST never shifts a day.
- Money is a plain `number` in EUR (USD only for `productCostUsd`). Round only for display, using the `fr-FR` locale.
- Cartons may be fractional inside the engine. Daily sales are `rate / 7`. Round only for display.
- FX rate = **USD per 1 EUR** (ECB convention, e.g. `1.08`). `EUR = USD / fxRate`.
- Percentages (`depositPct`) are stored as fractions from 0 to 1 (`0.3` = 30 %). The UI shows them as 0–100 %.

## Entities

### Scenario
`{ id, name?, createdAt, updatedAt, settings, containers: Container[], monthOverrides: Record<"YYYY-MM", MonthOverride>, initialStock: StockLot[] }`

`name` is optional. Scenarios are identified mainly by their **time to target** (see the Projection output).

### Settings (per scenario, all editable)
| Field | Default | Notes |
|---|---|---|
| `startDate` | today | Simulation day 0. |
| `horizonMonths` | 24 | Max 36. The horizon ends at `startDate + horizonMonths` months, and that last day is **included** in the simulation. |
| `startingCash` | 0 € | Bank balance on `startDate`. |
| `targetMonthlyCashFlow` | 0 € | Compared to each month's net cash flow. |
| `defaultMonthlyCharges` | 0 € | Includes everything the user considers a charge (rent, salaries, logistics…). |
| `defaultCartonsPerWeek` | 0 | Global sales rate. |
| `fxRate` | 1.08 | USD per EUR. |
| `safetyStockWeeks` | 4 | Drives low-stock markers and auto-plan. Safety stock threshold = `safetyStockWeeks × defaultCartonsPerWeek`, in cartons. It is **one fixed value** for the whole horizon: monthly sales-rate overrides don't change it. |
| `customerPaymentDays` | 45 | Delay between a sale and its cash-in. |
| `productionDays` | 30 | Order → departure from China. |
| `transitDays` | 45 | Departure → arrival in France. |
| `depositPct` | 30 % | Share of the product cost paid as a deposit. The rest is paid as the balance. |
| `depositOffsetDays` | 0 | Relative to the **order**. |
| `balanceOffsetDays` | 0 | Relative to the **departure**. |
| `freightOffsetDays` | 0 | Relative to the **arrival**. |
| `dutyOffsetDays` | 0 | Relative to the **arrival**. |
| `containerTemplate` | — | Default `cartons`, `productCostUsd`, `freightEur`, `dutyEur`, `salePricePerCarton` for new and auto-planned containers. |

These defaults are placeholders that the user edits. They are not facts about any supplier.

### MonthOverride
`{ charges?: number, cartonsPerWeek?: number }`. A missing field falls back to the settings default.

### StockLot (initial stock)
`{ cartons, salePricePerCarton, landedCostPerCarton }`. It is available on day 0 and sold first. Its landed cost is used only for the margin figures.

### Container
| Field | Notes |
|---|---|
| `id`, `label` | Default label `C1`, `C2`…: the lowest unused number, so gaps are filled (`C1`, `C3` → `C2`). |
| `orderDate` | The only stored absolute date. |
| `cartons` | |
| `productCostUsd` | Total for the container. |
| `fxRate?` | Overrides the settings value. |
| `freightEur`, `dutyEur` | Totals. |
| `salePricePerCarton` | EUR HT. |
| `productionDays?`, `transitDays?` | Override the settings values. |
| `depositPct?`, `depositOffsetDays?`, `balanceOffsetDays?`, `freightOffsetDays?`, `dutyOffsetDays?` | Override the settings values. |
| `autoPlanned` | `true` if auto-plan created it. Set to `false` as soon as the user edits or drags the container. |
| `isLate` | `true` if auto-plan had to clamp its order date to `startDate`, so a stock-out can't be avoided. Set only by auto-plan and never editable by the user. Reset to `false` together with `autoPlanned`. |

**Storage is offset-based.** Only `orderDate` is absolute. Every other date is derived:
```
departure = order + productionDays
arrival   = departure + transitDays
deposit   = order + depositOffsetDays        amount = productCostUsd × depositPct / fx
balance   = departure + balanceOffsetDays    amount = productCostUsd × (1 − depositPct) / fx
freight   = arrival + freightOffsetDays      amount = freightEur
duty      = arrival + dutyOffsetDays         amount = dutyEur
landedCostPerCarton = (productCostUsd / fx + freightEur + dutyEur) / cartons
```
This is why dragging the order moves every other marker with it (see `timeline-ui.md`).

### Input rules
Enforced in the forms and re-checked by the engine, which clamps or ignores bad values and never throws:
- Engine clamping: a non-finite value (NaN, ±Infinity, null) on an optional override counts as missing and falls back to the default. Negative amounts become 0. Days are rounded to whole days. An invalid `fxRate` falls back to the default. A container with 0 cartons or an unparseable `orderDate` is ignored by the simulation.
- `cartons` > 0. A container with 0 cartons is invalid.
- `fxRate` > 0.
- `depositPct` must be between 0 and 100 %.
- `productionDays` and `transitDays` must be 0 or more.
- Amounts, rates and `safetyStockWeeks` must be 0 or more.
- `horizonMonths` must be between 1 and 36.

## Daily simulation (`simulate(scenario) → Projection`)
For each day `d` from `startDate` to the end of the horizon, both included:
1. **Arrivals:** each container arriving on `d` adds a FIFO lot `{containerId, cartons, salePricePerCarton}`.
2. **Charges (Decided):** charges are debited only on a 1st of the month that falls inside the simulation, using that month's amount. If `startDate` is not a 1st, the start month has no charge, and the first charge is debited on the 1st of the next month.
3. **Supplier and logistics payments:** debit every deposit, balance, freight and duty payment dated `d`.
4. **Sales:** demand = `cartonsPerWeek(month of d) / 7`. Sell `min(demand, stock)` FIFO. Revenue is booked as a cash-in on `d + customerPaymentDays`.
5. **Lost sales (Decided default):** unmet demand is **lost**. It is not backordered. Record it as `lostCartons` and `lostRevenue`. `lostRevenue` values each lost carton at the **container template** `salePricePerCarton` (**Decided**).
6. Record `balance`, `stock`, `cashIn`, `cashOut` and `capitalTied` for `d`.
   - `capitalTied` (**capital tied up**, also called **capital held up**) = the money already paid for goods that are **not in stock yet**. On day `d`, it is the sum of every deposit, balance, freight and duty payment dated on or before `d` for containers whose arrival is after `d`.
   - It drops to 0 for a container on its arrival day. Payments dated after the arrival never count.
   - Payments dated before `startDate` for a container still in transit on `startDate` **do count** (**Decided**): they are skipped as cash-outs (already in `startingCash`) but the money is tied up from day 0 until the arrival.
   - **Stock is not tied-up capital.** Cartons in stock (initial stock included) and sales not yet collected are excluded.

Within a day the order is: arrivals, charges, payments, sales, then cash-ins (so a 0-day payment term is collected the same day). Same-day arrivals join the FIFO queue in the scenario's container order, after the initial stock lots (in their array order).

**Edge cases:**
- Payments dated before `startDate` are assumed to be already included in `startingCash` and are skipped. Arrivals before `startDate` are assumed to be part of `initialStock`.
- Cash-ins that fall after the horizon are dropped. Expose their total as `receivablesAtEnd`.

### Projection output
- Daily series: `{ day, balance, stock, capitalTied, cashIn, cashOut, sold, lost }`.
- Monthly rows: `{ month, cashIn, cashOut, charges, netCashFlow, vsTarget, cartonsSold, lostCartons, minBalance, maxCapitalTied }`. `netCashFlow` includes charges (`cashOut` already contains them; `charges` is the part of `cashOut` that is charges). One row per calendar month the simulation touches; partial first and last months cover only the simulated days.
- Events:
  - Container events `order | deposit | departure | balance | freight | duty | arrival`, each with `{containerId, day, amount?}`.
  - Stock events `stockout | lowStock`. They are emitted only when the state changes: stock reaches 0 while demand > 0, or stock drops below the safety stock threshold (see Settings).
    - The stock state of each day is `out` (stock 0 and demand > 0 that day, even if the demand was fully met), `low` (stock < threshold) or `ok`. An event fires when the state changes to `out` (`stockout`) or to `low` (`lowStock`, also after an arrival that ends a stock-out but stays under the threshold). Once `out`, a day with stock 0 and no demand (0-rate month) stays `out`, so the same stock-out doesn't fire twice.
    - With a threshold of 0, `lowStock` never fires.
- Summary:
  - **`timeToTarget`**: the first month whose `netCashFlow` ≥ `targetMonthlyCashFlow`, as a month and a count of months from the start. It is `null` ("not reached") if no month reaches the target.
    - `monthsFromStart` is the month index: the start month is 0 ("Target in 7 months · Jun 2027" for a Nov 2026 start).
    - **Decided:** a partial start month (`startDate` after the 1st) appears in the monthly rows but never counts as reaching the target.
  - `minBalance` and its date.
  - Peak `capitalTied` and its date.
  - `requiredCartonsPerWeek` (see below).
  - Total lost sales.

## Target reachability
Ordering cannot raise sales above the global rate. It only prevents stock-outs. So show:
```
avgMarginPerCarton     = weighted avg (by cartons) over containers of (salePricePerCarton − landedCostPerCarton)
                         (no containers → initial stock lots; none either → container template)
avgMonthlyCharges      = average over the horizon months (every month the simulation touches) of the effective charges (overrides included)
requiredCartonsPerWeek = (targetMonthlyCashFlow + avgMonthlyCharges) / avgMarginPerCarton × 12 / 52
```
Only valid containers count, and lots with 0 cartons are ignored. If `avgMarginPerCarton` ≤ 0, or there is nothing to average (the fallback template has 0 cartons), the result is "unreachable" instead of a number.
Show it next to the current rate. If the required rate is above the current rate, the target cannot be reached on average, whatever the ordering plan.

## Auto-plan (`autoPlan(scenario) → Container[]`)
**Goal:** avoid stock-outs while keeping as little cash as possible tied up. This means ordering each container **as late as possible**.
1. Remove the containers with `autoPlanned: true`. Keep manual ones.
2. Simulate. Find the first day `b` where projected stock falls below the safety stock threshold (see Settings).
   - **Decided:** only the threshold counts. Lost sales alone are not a breach: with a threshold of 0, auto-plan adds nothing, which is fine as long as the target is met.
3. Add a template container with `orderDate = b − (productionDays + transitDays)` (settings lead times; the new container carries no overrides, is labelled with the next free `C<n>` and is appended after the existing containers). If that date is before `startDate`, set it to `startDate` and set `isLate: true` (a stock-out can't be avoided).
4. Simulate again and look for the next breach **only from the arrival day of the container just added** (that day included). This way a late container, which arrives after `b`, doesn't make the loop find the same breach again. Repeat until the rest of the horizon has no breach.
   - Stop immediately if the template has 0 cartons or the sales rate is 0 over the whole horizon (every month, overrides included).
   - Hard cap: 200 containers, as a guard against an endless loop.
5. Return the containers and the resulting **average order interval in weeks**, which the UI shows as the answer to "how often should I order?".
   - **Decided:** it covers every container in the result (manual and auto-planned), sorted by order date: `(last − first) / (count − 1) / 7`. There is no value with fewer than 2 containers.
