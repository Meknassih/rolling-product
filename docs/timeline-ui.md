# Timeline UI

## Layout (top → bottom)
1. **Toolbar:**
   - **Scenario list** (new, duplicate, rename, delete):
     - Each entry's main label is its **time to target** (e.g. "Target in 7 months · Jun 2027", or "Target not reached").
     - Below it: the optional name and metadata (containers count, min balance, last updated).
     - There is no comparison view.
   - Add container: created from the container template, ordered at the date in the center of the current view. Double-clicking empty timeline space also adds one, ordered on that date.
     - While the template has 0 cartons, the button is disabled (its tooltip says to set the template first) and double-click does nothing: a 0-carton container is invalid and would fail validation on the next load.
   - Auto-plan, showing the resulting interval in weeks and the required vs current cartons/week.
   - Export JSON, Import JSON.
   - **Wipe all data.** It asks for confirmation, deletes the IndexedDB database, and resets to an empty default scenario.
   - The auto-plan result shows "Order every N weeks" and the number of late containers. The required vs current cartons/week is always shown next to it (red when the required rate is above the current one or unreachable).
2. **Timeline:** full window width, no side margins, about 50 vh tall. Its lanes, sharing one x axis:
   - **Balance chart:** daily cash balance line, with the area below 0 € tinted red. A second, dimmer line shows `capitalTied`: money already paid for goods not in stock yet (see `domain-model.md`). Stock is not tied-up capital.
   - **Stock lane:** thin area showing cartons in stock, with the safety stock threshold drawn as a flat dashed line (it doesn't change with the monthly overrides).
   - **Month strip:** one cell per month showing its net cash flow, green if ≥ target and red if < target.
   - **Axis:** month gridlines. Day ticks are added when zoomed in far enough.
   - The y scales of the balance chart and the stock lane fit the data in the visible range.
   - **Hover readout:** hovering the lanes (balance chart down to the axis, not the marker handles) shows the exact values of the day under the cursor:
     - A dashed vertical crosshair at that day, from the balance chart through the month strip, and a dot on each line (balance, capital tied up, stock).
     - A tooltip beside the crosshair: date, balance (red below 0 €), capital tied up, stock in cartons (amber "below safety", red "out" at 0 with demand that day), and the month's net cash flow with its difference vs target. It flips to the left near the right edge.
     - Values are end-of-day. Nothing is shown outside the simulated days, while panning or dragging (the drag tooltip replaces it), or after the pointer leaves the timeline. Zooming with a still cursor refreshes it.
3. **Collapsible "Settings" panel** (collapsed by default). It edits the starting values and every default from `domain-model.md` → Settings:
   - Start date, horizon, starting cash, target, monthly charges, sales rate.
   - FX rate, safety stock, customer payment days.
   - Lead times and payment schedule.
   - Container template.
   - Initial stock lots (add/remove).
4. **Detail panel:** the editable form for the selected container. With nothing selected, it shows the monthly overrides table instead (charges and cartons/week per month).

- **Desktop only.** There is no mobile or touch layout.
- **Startup:**
  - Show a simple loading state until IndexedDB has been read.
  - The app starts **empty**: one unnamed scenario with zero defaults and no containers.
  - The initial view shows the whole horizon.
  - If stored scenarios fail validation at startup, they are skipped and a dismissible notice says how many.

## Zoom & pan
- The mouse wheel zooms only while the pointer is over the timeline. Zoom is anchored on the cursor date.
  - Attach the listener with `addEventListener('wheel', …, { passive: false })` and call `preventDefault`. React's `onWheel` is passive and can't block page scroll.
- The visible span runs from **14 days** (most zoomed in) to **3 years** (3 × 366 days, so a whole 36-month horizon fits; most zoomed out). The view can't go before `startDate − 30 days` or after the horizon + 30 days, so for a short horizon the widest view is those bounds. Days outside the simulation are dimmed.
- Dragging empty timeline space pans the view.
- The view range is kept in UI state. It is not saved.

## Markers
Each marker is a vertical line across the balance chart and stock lane, with a grab handle and an icon at the top. Every marker type has its own color.

| Marker | Visible | Drag effect |
|---|---|---|
| Order | always | Moves the whole container: `orderDate` changes and every other marker follows. |
| Arrival | always | Changes the container's `transitDays`. |
| Departure | when selected | Changes `productionDays`. Arrival moves with it because transit is kept. |
| Deposit | when selected | Changes `depositOffsetDays` (relative to order). |
| Balance payment | when selected | Changes `balanceOffsetDays` (relative to departure). |
| Freight payment | when selected | Changes `freightOffsetDays` (relative to arrival). |
| Duty payment | when selected | Changes `dutyOffsetDays` (relative to arrival). |
| Stock-out / low stock | always | Read-only (computed). |

- When a container is selected, a faint band from order to arrival highlights it.
- **Same-day markers:** when several markers fall on the same day (e.g. deposit on order, freight and duty on arrival), their handles are stacked vertically so each one can be grabbed. The lines stay on top of each other.
  - Handles that would overlap on screen (close days when zoomed out) are stacked the same way. Handles stay fully inside the timeline even when their line is at the edge.
  - Order and arrival handles show the container label next to their icon. A late container (`isLate`) has a red outline on its order handle.
- **Constraints:**
  - Drags snap to whole days.
  - Departure can't be before the order.
  - Arrival can't be before the departure.
  - Payment offsets may be negative.
- **Live feedback:** the projection is recomputed on every pointer move while dragging, so the balance, stock and month strip update live. Data is saved to IndexedDB only on pointer up.
- Dragging or editing a container sets its `autoPlanned` flag to `false`.
- A tooltip next to the cursor shows the date and amount during a drag (payments: the EUR amount; departure and arrival: the resulting production or transit days). It flips to the left of the cursor near the right edge.
- Dragging a marker of an unselected container selects it. A drag that ends on the starting day changes nothing.
- Use pointer events with `setPointerCapture` so the drag continues outside the SVG.
- **Keyboard:** handles are focusable (Tab). Enter or Space acts like a click. ←/→ move a container marker by one day (Shift: one week), following the drag table, and save at once.

## Selection & form
- Clicking an Order or Arrival marker selects that container and reveals its inner markers.
- Clicking an inner marker (deposit, departure, balance, freight, duty) keeps the selection and focuses the matching field in the form.
- Clicking a stock-out or low-stock marker shows a read-only card in the detail panel: date, stock level, cartons lost until the next arrival.
- Clicking empty space (without dragging) deselects it. `Esc` also deselects.
- The form shows every container field from `domain-model.md`:
  - Override fields display the inherited default as a placeholder and have a "reset to default" action.
  - Computed values are read-only: arrival date, landed cost per carton, EUR amount of each payment, and margin per carton.
- Edits apply live (debounced save). There is also a delete-container button, which asks for confirmation.
- Inner marker → focused field: deposit → deposit offset, departure → production days, balance → balance offset, freight → freight offset, duty → duty offset.
- The `Auto-planned` and `Late` flags are shown as read-only badges next to the container label.

## Visual
- **Dark theme only.**
- Tokens are defined in `app/globals.css` under `@theme`.
- No light-mode media query and no `dark:` variants.
- Use the `fr-FR` number format with €, and US$ for USD inputs.
- Number inputs accept fr-FR (`1 234,5`) and plain (`1234.5`) input. Valid edits apply live; invalid ones show an error under the field, are not applied, and the field reverts to the stored value on blur. Optional override fields accept a blank value, meaning "use the default" (shown as the placeholder).
- UI text is in English.
