# Sprints

The build is split into 12 sprints. Each one is sized for a single LLM coding session: it touches a small set of files, has a clear input (the docs and the previous sprints) and finishes with checks the agent can run itself.

## Rules for every sprint
- Read `AGENTS.md` and the doc sections listed for the sprint before writing code. For any Next.js code, read the matching guide in `node_modules/next/dist/docs/01-app/`.
- Stay inside the sprint's scope. If the spec is unclear, stop and ask. Don't guess, and don't change a **Decided** rule.
- Done means `npm test`, `npm run lint` and `npm run build` all pass, plus the manual checks listed for UI sprints (`npm run dev`).
- One commit per sprint, so a bad sprint can be reverted on its own.

## Overview

| # | Sprint | Main output | Depends on |
|---|---|---|---|
| 0 | Project setup | Dependencies, Vitest, dark shell | — |
| 1 | Engine foundations | `types.ts`, `dates.ts`, `derive.ts` | 0 |
| 2 | Daily simulation core | `simulate.ts` daily loop | 1 |
| 3 | Projection outputs | Monthly rows, events, summary | 2 |
| 4 | Auto-plan | `autoplan.ts` | 3 |
| 5 | Storage & state | IndexedDB, zod schema, store | 1 |
| 6 | Settings & overrides panels | `SettingsPanel`, `MonthOverridesTable` | 5 |
| 7 | Timeline rendering, zoom & pan | Lanes, axis, wheel zoom, pan | 3, 5 |
| 8 | Markers & selection | Markers, stacking, selection, stock cards | 7 |
| 9 | Marker dragging | Drag with live preview | 8 |
| 10 | Container form | `ContainerForm` | 8 |
| 11 | Toolbar, scenarios, import/export, wipe | `Toolbar`, `ScenarioList`, `importExport.ts` | 4, 5, 10 |
| 12 | Hardening & polish | Edge cases, performance, docs | all |

Sprints 1–4 (engine) and 5–6 (storage and forms) can run in parallel after sprint 1. Every sprint from 7 on needs the engine to be finished.

---

## Sprint 0: Project setup
**Read:** `architecture.md` (Dependencies, Folder layout), `timeline-ui.md` (Visual), the Next.js guides on CSS/Tailwind and on client components.
- Install `d3-scale`, `d3-time`, `idb`, `zod`, and as dev dependencies `vitest`, `@types/d3-scale`, `@types/d3-time`.
- Add `vitest.config.ts` and the `"test": "vitest run"` script.
- Replace the Create Next App boilerplate: `app/page.tsx` renders one `'use client'` component that shows a placeholder. Remove `next/image` and every `dark:` class.
- `app/globals.css`: dark-only `@theme` tokens (background, surface, border, text, muted, positive/negative, one color per marker type, balance line, capital-tied line, stock area). No light-mode media query.
- Create the empty folders from the folder layout.

**Done when:** `npm test` runs (one smoke test), lint and build pass, and the page is dark with no leftover boilerplate.

## Sprint 1: Engine foundations
**Read:** `domain-model.md` in full.
- `types.ts`: `Scenario`, `Settings`, `ContainerTemplate`, `Container`, `MonthOverride`, `StockLot`, and the `Projection` types (daily point, monthly row, events, summary).
- `dates.ts`: ISO ↔ UTC day number, add days, add months, month key `YYYY-MM`, first-of-month test, end of horizon (last day included). No `Date` local-time methods.
- `derive.ts`:
  - `effectiveContainer(container, settings)`: merges the overrides with the settings.
  - `deriveContainer(...)`: departure, arrival, the four payment dates and amounts, landed cost per carton.
  - `cartonsPerWeek(month)` and `chargesFor(month)`: apply the month overrides.
  - Input clamping: no NaN, Infinity, negative or out-of-range values; never throws.
- `defaults.ts`: `createDefaultScenario(today)` and `nextContainerLabel(containers)` (`C1`, `C2`…, next unused number).

**Tests:** end of horizon included, derived dates and amounts with and without overrides, FX conversion, landed cost, clamping of every input rule, label numbering with gaps.

## Sprint 2: Daily simulation core
**Read:** `domain-model.md` → Daily simulation, Edge cases.
- `simulate.ts`, daily loop only: arrivals as FIFO lots (initial stock first), charges on the 1st, supplier and logistics payments, sales at `rate / 7`, lost sales, cash-in at `d + customerPaymentDays`, and the daily `balance`, `stock`, `capitalTied`, `cashIn`, `cashOut`, `sold`, `lost`.
- Skip payments before `startDate` and arrivals before `startDate`. Drop cash-ins after the horizon and sum them into `receivablesAtEnd`.
- Keep the loop O(days + events): index payments and arrivals by day before the loop.

**Tests:** FIFO across lots with different prices, initial stock sold first, lost sales on a stock-out, payment offsets, FX, no charge in a start month that begins after the 1st, cash-in delay, payments and arrivals before `startDate` skipped, receivables at the end, `capitalTied` (only payments for containers not arrived yet; 0 from the arrival day; stock and receivables excluded), no NaN with bad inputs.

## Sprint 3: Projection outputs
**Read:** `domain-model.md` → Projection output, Target reachability.
- Monthly rows (`netCashFlow` includes charges, `vsTarget`, `minBalance`, `maxCapitalTied`…).
- Container events (`order` … `arrival`, with amounts).
- Stock events `stockout` and `lowStock`, emitted only when the state changes.
- Summary: `timeToTarget`, `minBalance` and its date, peak `capitalTied` and its date, `requiredCartonsPerWeek` (or "unreachable"), total lost sales.

**Tests:** month rows for a partial first month, low-stock threshold stays at `safetyStockWeeks × defaultCartonsPerWeek` when a month override changes the rate, `timeToTarget` reached and `null`, `requiredCartonsPerWeek` with its three margin fallbacks and the unreachable case, stock events firing once per state change.

## Sprint 4: Auto-plan
**Read:** `domain-model.md` → Auto-plan.
- `autoplan.ts`: remove auto-planned containers, then loop simulate → first safety breach → add a template container ordered as late as possible. Clamp the order date to `startDate` and set `isLate`. Look for the next breach only after the arrival of the container just added. Stop when the template has 0 cartons or the rate is 0 over the whole horizon. Hard cap of 200 containers.
- Return the containers and the average order interval in weeks.

**Tests:** latest order date is exact, `isLate` flag, a late container doesn't make the loop repeat the same breach, manual containers kept, termination when the rate or template is 0, the cap, the interval value, the result has no breach when one is avoidable.

## Sprint 5: Storage & state
**Read:** `architecture.md` → State, Storage. The Next.js guide on client components and prerendering.
- `lib/storage/schema.ts`: zod schemas for `Scenario` and its parts, `schemaVersion`, a `migrate()` entry point (identity for v1).
- `lib/storage/db.ts`: `idb` database `rolling-product` v1, stores `scenarios` and `meta`. Load all, save one (debounced to about 300 ms), delete one, set the active id, `wipe()`.
- `lib/state/`: store holding the scenario list, the active scenario and UI state (selected container, selected stock event, view range, drag preview). Actions: update settings, upsert, delete and add containers, set month override, set initial stock, scenario CRUD.
- Startup: loading state until IndexedDB is read, then the stored data, or one empty default scenario.
- IndexedDB is only touched in effects and event handlers.

**Tests (Vitest):** zod accepts a default scenario and rejects bad ones, the reducer and actions (pure parts). The IndexedDB wiring is checked by hand: reload keeps the data.

## Sprint 6: Settings & overrides panels
**Read:** `timeline-ui.md` → Layout 3 and 4, `domain-model.md` → Settings, Input rules.
- App shell layout: toolbar slot, timeline slot (about 50 vh, full width), settings panel, detail panel.
- Shared number, money, date and percent inputs (`fr-FR` format, € and US$, validation from the input rules).
- `SettingsPanel` (collapsed by default): every setting, the container template, initial stock lots (add and remove).
- `MonthOverridesTable`: one row per horizon month, charges and cartons/week, blank = default shown as a placeholder.
- Temporary debug view: summary numbers from `simulate` under the panels, removed in sprint 7.

**Manual check:** edits persist after a reload, invalid input is refused, the summary changes as values change.

## Sprint 7: Timeline rendering, zoom & pan
**Read:** `timeline-ui.md` → Layout 2, Zoom & pan; `architecture.md` → Rendering the timeline.
- `Timeline.tsx`: SVG root, width from `ResizeObserver`, `scaleUtc` x scale from the view range, projection via `useMemo`.
- `BalanceChart` (balance line, red tint below 0 €, dimmer `capitalTied` line, decimated to about one point per pixel), `StockLane` (area plus dashed safety line), `MonthStrip` (net cash flow, green or red against the target), `Axis` (month gridlines, day ticks when zoomed in).
- The y scales fit the data in the visible range.
- Wheel zoom with a non-passive native listener, anchored on the cursor, span limited to 14 days–3 years, range clamped to `startDate − 30 d` and the horizon + 30 d. Drag on empty space pans.
- Pure helpers (scale ranges, zoom and clamp math, decimation) go in `lib/timeline/` with Vitest tests.

**Manual check:** the initial view shows the whole horizon, zoom stays under the cursor, the page never scrolls while zooming, resizing redraws.

## Sprint 8: Markers & selection
**Read:** `timeline-ui.md` → Markers, Selection & form.
- `Markers`: Order and Arrival always visible; inner markers (deposit, departure, balance, freight, duty) only for the selected container; stock-out and low-stock markers always visible. One color per type, a handle and an icon.
- Same-day stacking of handles (pure helper in `lib/timeline/`, tested).
- Selection band from order to arrival.
- Clicks: Order or Arrival selects the container, an inner marker keeps the selection and records which field to focus, a stock marker selects that event, empty space or `Esc` deselects.
- `StockEventCard` in the detail panel: date, stock level, cartons lost until the next arrival.
- The detail panel shows a placeholder for the container form (built in sprint 10).

## Sprint 9: Marker dragging
**Read:** `timeline-ui.md` → Markers (drag table, constraints, live feedback).
- Pure helper `applyMarkerDrag(container, marker, newDay, settings) → Container` in `lib/timeline/`, covering every row of the drag table, snapping to whole days, departure ≥ order, arrival ≥ departure, negative payment offsets allowed, and `autoPlanned = isLate = false`. Fully unit-tested.
- Pointer events with `setPointerCapture`. The drag preview lives in the store and feeds `simulate`, so every lane updates live. Commit and save only on pointer up.
- Tooltip next to the cursor with the date and amount.
- A click without movement is still a click (selection), not a drag.
- Double-click on empty space adds a template container ordered on that day.

**Manual check:** every marker type drags as specified, lanes update while dragging, nothing is saved until release.

## Sprint 10: Container form
**Read:** `timeline-ui.md` → Selection & form, `domain-model.md` → Container, Input rules.
- `ContainerForm`: every container field, override fields show the inherited default as a placeholder and have "reset to default".
- Read-only computed values: arrival date, landed cost per carton, EUR amount of each payment, margin per carton.
- Edits apply live (debounced save) and set `autoPlanned = isLate = false`. `isLate` is shown read-only, never as an input.
- Delete container with `ConfirmDialog`.
- Clicking an inner marker focuses the matching field.

## Sprint 11: Toolbar, scenarios, import/export, wipe
**Read:** `timeline-ui.md` → Layout 1, `architecture.md` → Import / export, Storage (Wipe).
- `ScenarioList`: new, duplicate, rename, delete. The main label is the time to target, with the name and metadata under it (containers count, min balance, last updated).
- Add container at the center date of the view.
- Auto-plan button: runs `autoPlan`, shows the interval in weeks and the required vs current cartons/week, and marks late containers.
- `lib/storage/importExport.ts`: export file `rolling-product-YYYY-MM-DD.json`; import validates with zod, adds scenarios with new ids, adds "(imported)" to duplicate names, lists the failing fields and changes nothing on failure. Pure parts tested with Vitest.
- Wipe all data: `ConfirmDialog`, close the connection, delete the database, reset to one empty default scenario.

## Sprint 12: Hardening & polish
- Run a realistic scenario (36 months, about 20 containers) and check that dragging stays smooth. Profile `simulate` and the render path if it doesn't.
- Go through every rule in `domain-model.md` and every test listed in `architecture.md` → Testing and fill the gaps.
- Empty and extreme states: no containers, rate 0, horizon 1 and 36 months, everything at 0.
- Keyboard and focus details, number formatting everywhere, tooltip placement near the edges.
- Update the docs for every decision taken during the sprints.

---

## Decisions taken during the build
Each one is also written in the doc it belongs to.

| Topic | Decision | Doc |
|---|---|---|
| `timeToTarget` | A partial start month (start after the 1st) never counts as reaching the target (**Decided**). `monthsFromStart` is the month index, start month = 0. | domain-model.md → Projection output |
| Auto-plan breach | Only "stock < safety threshold" counts; lost sales alone are not a breach (**Decided**). | domain-model.md → Auto-plan |
| Order interval | Average over every container in the result, manual and auto-planned (**Decided**). | domain-model.md → Auto-plan |
| Stock events | States `ok` / `low` / `out`; an event fires on entering `low` or `out`; `out` is sticky while stock is 0 and there is no demand. | domain-model.md → Projection output |
| Max zoom-out | 3 × 366 days so a whole 36-month horizon fits. | timeline-ui.md → Zoom & pan |
| Adding containers | Refused while the template has 0 cartons. | timeline-ui.md → Layout |
| Inner marker focus | deposit → deposit offset, departure → production days, balance → balance offset, freight → freight offset, duty → duty offset. | timeline-ui.md → Selection & form |
| Wipe | Drops pending saves, deletes the database and resets the store, without a page reload. | architecture.md → Storage |
| Import | The first imported scenario becomes active; the file's schema version may not be newer than the app's. | architecture.md → Import / export |

