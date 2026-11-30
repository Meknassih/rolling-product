import { describe, expect, it } from "vitest";
import { autoPlan } from "@/lib/engine/autoplan";
import { parseIso } from "@/lib/engine/dates";
import { createDefaultScenario } from "@/lib/engine/defaults";
import { parseScenario } from "@/lib/storage/schema";
import { applyMarkerDrag } from "@/lib/timeline/drag";
import { activeScenario, canAddContainer, initialState, reducer, type Action, type AppState, type Ctx } from "../reducer";

let n = 0;
const ctx = (): Ctx => ({ now: "2026-11-30T00:00:00.000Z", today: "2026-11-30", newId: () => `id${++n}` });
const run = (s: AppState, a: Action) => reducer(s, a, ctx());

/** Every stored scenario must pass the schema, or it would be skipped on the next load. */
function expectStorable(state: AppState) {
  for (const s of state.scenarios) {
    const r = parseScenario(s);
    expect(r.ok ? [] : r.errors).toEqual([]);
  }
}

describe("every action leaves storable scenarios", () => {
  it("from the empty default scenario", () => {
    let s = reducer(initialState, { type: "init", scenarios: [], activeId: null }, ctx());
    expectStorable(s);

    // The default template has 0 cartons: adding a container is refused.
    expect(canAddContainer(activeScenario(s)!)).toBe(false);
    const before = s;
    s = run(s, { type: "addContainer", orderDate: "2026-12-15" });
    expect(s).toBe(before);
    expect(autoPlan(activeScenario(s)!).added).toBe(0);

    const steps: Action[] = [
      { type: "updateSettings", patch: { startingCash: 1000, defaultCartonsPerWeek: 80, defaultMonthlyCharges: 500 } },
      { type: "updateSettings", patch: { containerTemplate: { cartons: 1000, productCostUsd: 20000, freightEur: 3000, dutyEur: 1500, salePricePerCarton: 40 } } },
      { type: "addContainer", orderDate: "2026-12-15" },
      { type: "setMonthOverride", month: "2027-01", override: { charges: 0, cartonsPerWeek: 10 } },
      { type: "setMonthOverride", month: "2027-01", override: {} },
      { type: "setInitialStock", lots: [{ cartons: 0, salePricePerCarton: 0, landedCostPerCarton: 0 }] },
      { type: "renameScenario", id: "x", name: "ignored" },
    ];
    for (const a of steps) {
      s = run(s, a);
      expectStorable(s);
    }
    expect(activeScenario(s)!.containers).toHaveLength(1);

    // Auto-plan, drag, duplicate, rename, new, delete.
    s = run(s, { type: "setContainers", containers: autoPlan(activeScenario(s)!).containers });
    expectStorable(s);
    const c = activeScenario(s)!.containers[0];
    for (const kind of ["order", "departure", "arrival", "deposit", "balance", "freight", "duty"] as const) {
      s = run(s, { type: "setDragPreview", container: applyMarkerDrag(c, kind, parseIso("2027-03-01")!, activeScenario(s)!.settings) });
      s = run(s, { type: "commitDrag" });
      expectStorable(s);
    }
    s = run(s, { type: "duplicateScenario", id: s.activeId });
    s = run(s, { type: "renameScenario", id: s.activeId, name: "Copy" });
    s = run(s, { type: "newScenario" });
    s = run(s, { type: "deleteScenario", id: s.activeId });
    expectStorable(s);
    s = run(s, { type: "reset" });
    expectStorable(s);
  });
});

describe("load warning", () => {
  it("reports scenarios skipped at load time", () => {
    const a = createDefaultScenario("2026-01-01", { id: "a" });
    const s = reducer(initialState, { type: "init", scenarios: [a], activeId: "a", skipped: 2 }, ctx());
    expect(s.ui.loadWarning).toMatch(/2 stored scenarios were invalid/);
    expect(run(s, { type: "dismissLoadWarning" }).ui.loadWarning).toBeNull();
    expect(reducer(initialState, { type: "init", scenarios: [a], activeId: "a" }, ctx()).ui.loadWarning).toBeNull();
  });
});
