import { describe, expect, it } from "vitest";
import { createDefaultScenario } from "@/lib/engine/defaults";
import type { Container, Scenario } from "@/lib/engine/types";
import { diffForSave } from "../persist";
import { activeScenario, initialState, previewScenario, reducer, type Action, type AppState, type Ctx } from "../reducer";
import { createStore } from "../store";

let n = 0;
const ctx = (): Ctx => ({ now: `t${++n}`, today: "2026-01-01", newId: () => `id${++n}` });

function ready(scenarios: Scenario[] = [createDefaultScenario("2026-01-01", { id: "a", now: "t0" })]): AppState {
  return reducer(initialState, { type: "init", scenarios, activeId: scenarios[0]?.id ?? null }, ctx());
}

const run = (state: AppState, ...actions: Action[]) => actions.reduce((s, a) => reducer(s, a, ctx()), state);

function container(over: Partial<Container> = {}): Container {
  return {
    id: "c1",
    label: "C1",
    orderDate: "2026-02-01",
    cartons: 10,
    productCostUsd: 0,
    freightEur: 0,
    dutyEur: 0,
    salePricePerCarton: 0,
    autoPlanned: true,
    isLate: true,
    ...over,
  };
}

describe("init", () => {
  it("creates one empty default scenario when storage is empty", () => {
    const s = reducer(initialState, { type: "init", scenarios: [], activeId: null }, ctx());
    expect(s.status).toBe("ready");
    expect(s.scenarios).toHaveLength(1);
    expect(s.scenarios[0].containers).toEqual([]);
    expect(s.scenarios[0].settings.startDate).toBe("2026-01-01");
    expect(s.activeId).toBe(s.scenarios[0].id);
  });

  it("keeps the stored active id, or falls back to the first scenario", () => {
    const a = createDefaultScenario("2026-01-01", { id: "a" });
    const b = createDefaultScenario("2026-01-01", { id: "b" });
    expect(reducer(initialState, { type: "init", scenarios: [a, b], activeId: "b" }, ctx()).activeId).toBe("b");
    expect(reducer(initialState, { type: "init", scenarios: [a, b], activeId: "zzz" }, ctx()).activeId).toBe("a");
  });
});

describe("active scenario edits", () => {
  it("updates settings and the updatedAt timestamp", () => {
    const s = run(ready(), { type: "updateSettings", patch: { startingCash: 500 } });
    const a = activeScenario(s)!;
    expect(a.settings.startingCash).toBe(500);
    expect(a.updatedAt).not.toBe("t0");
  });

  it("adds a template container with the next label and selects it", () => {
    let s = run(ready(), { type: "updateSettings", patch: { containerTemplate: { cartons: 5, productCostUsd: 1, freightEur: 2, dutyEur: 3, salePricePerCarton: 4 } } });
    s = run(s, { type: "addContainer", orderDate: "2026-03-01" }, { type: "addContainer", orderDate: "2026-04-01" });
    const cs = activeScenario(s)!.containers;
    expect(cs.map((c) => c.label)).toEqual(["C1", "C2"]);
    expect(cs[0]).toMatchObject({ orderDate: "2026-03-01", cartons: 5, dutyEur: 3, autoPlanned: false, isLate: false });
    expect(s.ui.selectedContainerId).toBe(cs[1].id);
  });

  it("upsert inserts, replaces and clears autoPlanned/isLate", () => {
    let s = run(ready(), { type: "upsertContainer", container: container() });
    expect(activeScenario(s)!.containers[0]).toMatchObject({ autoPlanned: false, isLate: false });
    s = run(s, { type: "upsertContainer", container: container({ cartons: 99 }) });
    expect(activeScenario(s)!.containers).toHaveLength(1);
    expect(activeScenario(s)!.containers[0].cartons).toBe(99);
  });

  it("setContainers keeps the auto-plan flags", () => {
    const s = run(ready(), { type: "setContainers", containers: [container()] });
    expect(activeScenario(s)!.containers[0]).toMatchObject({ autoPlanned: true, isLate: true });
  });

  it("deletes a container and clears its selection", () => {
    const s = run(
      ready(),
      { type: "upsertContainer", container: container() },
      { type: "selectContainer", id: "c1" },
      { type: "deleteContainer", id: "c1" },
    );
    expect(activeScenario(s)!.containers).toEqual([]);
    expect(s.ui.selectedContainerId).toBeNull();
  });

  it("sets and clears month overrides", () => {
    let s = run(ready(), { type: "setMonthOverride", month: "2026-03", override: { charges: 10 } });
    expect(activeScenario(s)!.monthOverrides).toEqual({ "2026-03": { charges: 10 } });
    s = run(s, { type: "setMonthOverride", month: "2026-03", override: { charges: undefined } });
    expect(activeScenario(s)!.monthOverrides).toEqual({});
  });

  it("sets the initial stock", () => {
    const lots = [{ cartons: 1, salePricePerCarton: 2, landedCostPerCarton: 3 }];
    expect(activeScenario(run(ready(), { type: "setInitialStock", lots }))!.initialStock).toEqual(lots);
  });

  it("only touches the active scenario", () => {
    const a = createDefaultScenario("2026-01-01", { id: "a" });
    const b = createDefaultScenario("2026-01-01", { id: "b" });
    const s0 = ready([a, b]);
    const s = run(s0, { type: "updateSettings", patch: { startingCash: 1 } });
    expect(s.scenarios[1]).toBe(s0.scenarios[1]);
  });
});

describe("scenario CRUD", () => {
  it("creates a new scenario and makes it active", () => {
    const s = run(ready(), { type: "newScenario" });
    expect(s.scenarios).toHaveLength(2);
    expect(s.activeId).toBe(s.scenarios[1].id);
  });

  it("duplicates with a new id and a unique name", () => {
    let s = run(ready(), { type: "renameScenario", id: "a", name: "Base" }, { type: "upsertContainer", container: container() });
    s = run(s, { type: "duplicateScenario", id: "a" }, { type: "duplicateScenario", id: "a" });
    expect(s.scenarios.map((x) => x.name)).toEqual(["Base", "Base (copy)", "Base (copy) (copy)"]);
    expect(new Set(s.scenarios.map((x) => x.id)).size).toBe(3);
    expect(s.scenarios[1].containers).toEqual(s.scenarios[0].containers);
    expect(s.scenarios[1].containers).not.toBe(s.scenarios[0].containers);
  });

  it("keeps spaces while typing, trims when editing ends, and clears a blank name", () => {
    let s = ready();
    for (const typed of ["C", "Co", "Copy", "Copy ", "Copy B"]) s = run(s, { type: "renameScenario", id: "a", name: typed });
    expect(s.scenarios[0].name).toBe("Copy B");
    s = run(s, { type: "renameScenario", id: "a", name: "  X  ", final: true });
    expect(s.scenarios[0].name).toBe("X");
    s = run(s, { type: "renameScenario", id: "a", name: " ", final: true });
    expect("name" in s.scenarios[0]).toBe(false);
    s = run(s, { type: "renameScenario", id: "a", name: "" });
    expect("name" in s.scenarios[0]).toBe(false);
    s = run(s, { type: "renameScenario", id: "a", name: " Base  " });
    s = run(s, { type: "finishRename", id: "a" });
    expect(s.scenarios[0].name).toBe("Base");
    const same = run(s, { type: "finishRename", id: "a" });
    expect(same).toBe(s);
  });

  it("deletes a scenario, moves the active id, and never leaves the list empty", () => {
    let s = run(ready(), { type: "newScenario" });
    const second = s.activeId;
    s = run(s, { type: "deleteScenario", id: second });
    expect(s.activeId).toBe("a");
    s = run(s, { type: "deleteScenario", id: "a" });
    expect(s.scenarios).toHaveLength(1);
    expect(s.scenarios[0].id).not.toBe("a");
  });

  it("switching scenario resets the UI state", () => {
    let s = run(ready(), { type: "newScenario" }, { type: "selectContainer", id: "x" }, { type: "setViewRange", range: { start: 0, end: 10 } });
    s = run(s, { type: "setActive", id: "a" });
    expect(s.ui.selectedContainerId).toBeNull();
    expect(s.ui.viewRange).toBeNull();
  });

  it("adds imported scenarios and activates the first one", () => {
    const imp = createDefaultScenario("2026-05-01", { id: "imp" });
    const s = run(ready(), { type: "addScenarios", scenarios: [imp] });
    expect(s.scenarios.map((x) => x.id)).toEqual(["a", "imp"]);
    expect(s.activeId).toBe("imp");
  });

  it("reset leaves one empty default scenario", () => {
    const s = run(ready(), { type: "newScenario" }, { type: "reset" });
    expect(s.scenarios).toHaveLength(1);
    expect(s.scenarios[0].containers).toEqual([]);
  });
});

describe("UI state", () => {
  it("selects a container with a focus field, a stock event, and deselects", () => {
    let s = run(ready(), { type: "selectContainer", id: "c1", focusField: "duty" });
    expect(s.ui).toMatchObject({ selectedContainerId: "c1", focusField: "duty", focusSeq: 1 });
    s = run(s, { type: "selectContainer", id: "c1", focusField: "duty" });
    expect(s.ui.focusSeq).toBe(2);
    s = run(s, { type: "selectStockEvent", event: { type: "stockout", day: 5, stock: 0 } });
    expect(s.ui.selectedContainerId).toBeNull();
    expect(s.ui.selectedStockEvent?.day).toBe(5);
    s = run(s, { type: "deselect" });
    expect(s.ui.selectedStockEvent).toBeNull();
  });

  it("a drag preview doesn't change the scenario until commit", () => {
    const s0 = run(ready(), { type: "upsertContainer", container: container({ autoPlanned: false, isLate: false }) });
    const s1 = run(s0, { type: "setDragPreview", container: container({ orderDate: "2026-05-01" }) });
    expect(s1.scenarios).toBe(s0.scenarios);
    const sc = previewScenario(activeScenario(s1)!, s1.ui.dragPreview);
    expect(sc.containers[0].orderDate).toBe("2026-05-01");
    const s2 = run(s1, { type: "commitDrag" });
    expect(activeScenario(s2)!.containers[0]).toMatchObject({ orderDate: "2026-05-01", autoPlanned: false, isLate: false });
    expect(s2.ui.dragPreview).toBeNull();
  });
});

describe("store", () => {
  it("notifies subscribers only on change", () => {
    const store = createStore(ready(), ctx);
    let calls = 0;
    store.subscribe(() => calls++);
    store.dispatch({ type: "setActive", id: "missing" });
    expect(calls).toBe(0);
    store.dispatch({ type: "setViewRange", range: { start: 1, end: 2 } });
    expect(calls).toBe(1);
  });
});

describe("diffForSave", () => {
  it("finds changed and deleted scenarios and the active id change", () => {
    const s0 = run(ready(), { type: "newScenario" });
    const s1 = run(s0, { type: "updateSettings", patch: { startingCash: 1 } });
    expect(diffForSave(s0, s1)).toEqual({ changed: [s1.scenarios[1]], deleted: [], activeChanged: false });
    const s2 = run(s1, { type: "deleteScenario", id: s1.activeId });
    expect(diffForSave(s1, s2)).toMatchObject({ changed: [], deleted: [s1.activeId], activeChanged: true });
    // UI-only changes write nothing.
    const s3 = run(s2, { type: "setViewRange", range: { start: 0, end: 1 } });
    expect(diffForSave(s2, s3)).toEqual({ changed: [], deleted: [], activeChanged: false });
  });
});

describe("todayIso", () => {
  it("uses the local calendar date", async () => {
    const { todayIso } = await import("../store");
    expect(todayIso(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
  });
});
