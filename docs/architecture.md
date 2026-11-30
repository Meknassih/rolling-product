# Architecture

## Rendering
- `app/page.tsx` renders a single client component (`'use client'`). The app has no server data, API routes or server actions.
- IndexedDB is only accessed in effects or event handlers, never during render, so prerendering stays safe.

## Folder layout
```
app/                    layout, page, globals.css (Tailwind v4 @theme tokens, dark only)
components/
  timeline/             Timeline.tsx (SVG root, zoom/pan), BalanceChart, StockLane, MonthStrip, Markers, Axis
  panels/               ContainerForm, SettingsPanel, MonthOverridesTable, StockEventCard, ScenarioList, Toolbar, ConfirmDialog
  ui/                   shared inputs (number/money/percent/date/text fields, buttons)
lib/
  format.ts             fr-FR number, money (€, US$), percent, month and date formatting; fr-FR number parsing
  inputRules.ts         input rules from domain-model.md, shared by every form
  engine/               pure TS: types.ts, dates.ts, derive.ts (container dates/amounts), simulate.ts, autoplan.ts
  engine/__tests__/     Vitest specs
  storage/              db.ts (idb), schema.ts (zod), importExport.ts
  state/                reducer.ts (pure reducer, actions), store.ts (external store + useSyncExternalStore hook),
                        persist.ts (IndexedDB wiring: startup load, debounced saves)
```

## State
- A single store holds three things: the scenario list, the active scenario, and UI state (selected container id, view range, drag preview).
- The projection is computed from the active scenario using `useMemo` in `AppShell`, which passes it to the timeline and the detail panel. It is never stored.
- During a drag, a **preview** copy of the container is fed to `simulate`. On pointer up it is committed to the store, and the store saves it.
- The reducer is pure: the current time, today's date and the id generator are injected, so every action is unit-tested.
- Persistence subscribes to the store and saves each scenario whose object changed (by reference), debounced to 300 ms, plus a flush on `pagehide`. UI-only changes (selection, view range, drag preview) write nothing.

## Storage (IndexedDB via `idb`)
- Database `rolling-product`, version 1.
  - Object store `scenarios`, with key `id` and the whole `Scenario` as the value.
  - Object store `meta`, holding `activeScenarioId`.
- Writes are debounced to about 300 ms. Each scenario carries a `schemaVersion`, and migrations live in `schema.ts`.
- **Wipe:** drop the pending debounced saves (so nothing re-creates the old data), close the connection, `indexedDB.deleteDatabase('rolling-product')`, then reset the store to one empty default scenario and save it. The page is not reloaded.

## Import / export
- Export format: `{ app: "rolling-product", schemaVersion, exportedAt, scenarios: Scenario[] }`, downloaded as `rolling-product-YYYY-MM-DD.json`.
- Import:
  - Validate the file with zod.
  - Imported scenarios are **added** with new ids and never overwrite existing ones. If a name already exists, add a suffix "(imported)".
  - If validation fails, show which fields failed and change nothing.
  - The file's `schemaVersion` may not be newer than the app's. Each scenario goes through `migrate()` before validation.
  - The first imported scenario becomes the active one.

## Rendering the timeline
- Custom SVG built on `d3-scale` (`scaleUtc` for x, `scaleLinear` for y) and `d3-time` for ticks. It uses no charting library and no d3 DOM manipulation: React renders all the SVG.
- The balance line is a single `<path>`. When zoomed out, decimate it to about one point per pixel column.
- Measure the timeline width with `ResizeObserver`.
- Pure helpers live in `lib/timeline/` (view range clamping, zoom and pan math, visible slice, min/max decimation, y extents) and are unit-tested. The view range is stored in fractional day numbers with an exclusive end; series points and markers sit at the middle of their day.

## Testing
- Use **Vitest** for `lib/engine`. Each rule in `docs/domain-model.md` gets at least one test, including:
  - FIFO across lots.
  - Lost sales on a stock-out.
  - Payment offsets.
  - FX conversion.
  - Charges on the 1st of the month (none for a start month that begins after the 1st).
  - Cash-in delayed by the payment terms.
  - Payments before `startDate` skipped.
  - Auto-plan: latest order date, the `isLate` flag, manual containers kept, and termination when the rate or template cartons are 0.
  - Input clamping: no NaN or Infinity in the projection.
  - `timeToTarget`, and `requiredCartonsPerWeek` "unreachable" when the margin is ≤ 0.
- Every reducer action that writes a scenario must leave data that passes the zod schema (`lib/state/__tests__/invariants.test.ts`); otherwise the scenario would be skipped on the next load.
- Pure UI helpers (`lib/format.ts`, `lib/inputRules.ts`, `lib/timeline/*`, `lib/storage/importExport.ts`) are unit-tested too.
- UI is verified manually with `npm run dev`. There are no E2E tests for now.

## Dependencies to add
`d3-scale`, `d3-time`, `idb`, `zod` (runtime); `vitest`, `@types/d3-scale`, `@types/d3-time` (dev).
