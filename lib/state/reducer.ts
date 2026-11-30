// Pure app state reducer. See docs/architecture.md → State.
import { createDefaultScenario, nextContainerLabel } from "@/lib/engine/defaults";
import type {
  Container,
  ContainerEventType,
  IsoDate,
  MonthKey,
  MonthOverride,
  Scenario,
  Settings,
  StockEvent,
  StockLot,
} from "@/lib/engine/types";

/** Visible x range of the timeline, in (possibly fractional) day numbers. */
export interface ViewRange {
  start: number;
  end: number;
}

export interface UiState {
  selectedContainerId: string | null;
  /** Inner marker clicked last: the matching form field gets the focus. */
  focusField: ContainerEventType | null;
  /** Bumped on every focus request, so clicking the same marker twice focuses again. */
  focusSeq: number;
  selectedStockEvent: StockEvent | null;
  /** null = the whole horizon. Not saved. */
  viewRange: ViewRange | null;
  /** Container being dragged; fed to the simulation instead of the stored one. */
  dragPreview: Container | null;
  /** Shown once after startup when stored scenarios failed validation and were skipped. */
  loadWarning: string | null;
}

export interface AppState {
  status: "loading" | "ready";
  scenarios: Scenario[];
  activeId: string;
  ui: UiState;
}

export const initialUi: UiState = {
  selectedContainerId: null,
  focusField: null,
  focusSeq: 0,
  selectedStockEvent: null,
  viewRange: null,
  dragPreview: null,
  loadWarning: null,
};

export const initialState: AppState = { status: "loading", scenarios: [], activeId: "", ui: initialUi };

/** Impure inputs, injected so the reducer stays pure and testable. */
export interface Ctx {
  /** ISO timestamp. */
  now: string;
  today: IsoDate;
  newId: () => string;
}

export type Action =
  | { type: "init"; scenarios: Scenario[]; activeId: string | null; skipped?: number }
  // Active scenario
  | { type: "updateSettings"; patch: Partial<Settings> }
  | { type: "addContainer"; orderDate: IsoDate }
  | { type: "upsertContainer"; container: Container }
  | { type: "deleteContainer"; id: string }
  | { type: "setContainers"; containers: Container[] }
  | { type: "setMonthOverride"; month: MonthKey; override: MonthOverride }
  | { type: "setInitialStock"; lots: StockLot[] }
  // Scenarios
  | { type: "newScenario" }
  | { type: "duplicateScenario"; id: string }
  /** While typing, the name is kept as typed; `final` (end of editing) trims it. Blank = unnamed. */
  | { type: "renameScenario"; id: string; name: string; final?: boolean }
  /** End of editing: trims the stored name. */
  | { type: "finishRename"; id: string }
  | { type: "deleteScenario"; id: string }
  | { type: "setActive"; id: string }
  | { type: "addScenarios"; scenarios: Scenario[] }
  | { type: "reset" }
  // UI
  | { type: "selectContainer"; id: string | null; focusField?: ContainerEventType | null }
  | { type: "selectStockEvent"; event: StockEvent | null }
  | { type: "deselect" }
  | { type: "dismissLoadWarning" }
  | { type: "setViewRange"; range: ViewRange | null }
  | { type: "setDragPreview"; container: Container | null }
  | { type: "commitDrag" };

export function activeScenario(state: AppState): Scenario | undefined {
  return state.scenarios.find((s) => s.id === state.activeId);
}

function withActive(state: AppState, ctx: Ctx, fn: (s: Scenario) => Scenario): AppState {
  const scenarios = state.scenarios.map((s) => (s.id === state.activeId ? { ...fn(s), updatedAt: ctx.now } : s));
  return { ...state, scenarios };
}

/** A new container from the settings template. */
export function templateContainer(scenario: Scenario, orderDate: IsoDate, id: string): Container {
  return {
    id,
    label: nextContainerLabel(scenario.containers),
    orderDate,
    ...scenario.settings.containerTemplate,
    autoPlanned: false,
    isLate: false,
  };
}

/** New containers come from the template, so it needs more than 0 cartons. */
export function canAddContainer(scenario: Scenario): boolean {
  const c = scenario.settings.containerTemplate.cartons;
  return typeof c === "number" && Number.isFinite(c) && c > 0;
}

/** A user edit: the container is no longer auto-planned nor late. */
function edited(c: Container): Container {
  return { ...c, autoPlanned: false, isLate: false };
}

function cleanOverride(o: MonthOverride): MonthOverride | null {
  const out: MonthOverride = {};
  if (o.charges !== undefined) out.charges = o.charges;
  if (o.cartonsPerWeek !== undefined) out.cartonsPerWeek = o.cartonsPerWeek;
  return out.charges === undefined && out.cartonsPerWeek === undefined ? null : out;
}

function uniqueName(name: string | undefined, taken: Set<string>, suffix: string): string | undefined {
  if (!name) return name;
  let candidate = name;
  while (taken.has(candidate)) candidate = `${candidate} ${suffix}`;
  return candidate;
}

function withScenario(state: AppState, scenarios: Scenario[], activeId: string): AppState {
  return { ...state, scenarios, activeId, ui: activeId === state.activeId ? state.ui : initialUi };
}

export function reducer(state: AppState, action: Action, ctx: Ctx): AppState {
  switch (action.type) {
    case "init": {
      const scenarios = action.scenarios.length > 0 ? action.scenarios : [createDefaultScenario(ctx.today, { id: ctx.newId(), now: ctx.now })];
      const activeId = scenarios.some((s) => s.id === action.activeId) ? action.activeId! : scenarios[0].id;
      const skipped = action.skipped ?? 0;
      const loadWarning =
        skipped > 0 ? `${skipped} stored scenario${skipped === 1 ? " was" : "s were"} invalid and could not be loaded.` : null;
      return { status: "ready", scenarios, activeId, ui: { ...initialUi, loadWarning } };
    }

    case "dismissLoadWarning":
      return { ...state, ui: { ...state.ui, loadWarning: null } };

    case "updateSettings":
      return withActive(state, ctx, (s) => ({ ...s, settings: { ...s.settings, ...action.patch } }));

    case "addContainer": {
      const scenario = activeScenario(state);
      // A container with 0 cartons is invalid: it would fail validation on the next load.
      if (!scenario || !canAddContainer(scenario)) return state;
      const c = templateContainer(scenario, action.orderDate, ctx.newId());
      const next = withActive(state, ctx, (s) => ({ ...s, containers: [...s.containers, c] }));
      return { ...next, ui: { ...next.ui, selectedContainerId: c.id, focusField: null, selectedStockEvent: null } };
    }

    case "upsertContainer": {
      const c = edited(action.container);
      return withActive(state, ctx, (s) => {
        const exists = s.containers.some((x) => x.id === c.id);
        return { ...s, containers: exists ? s.containers.map((x) => (x.id === c.id ? c : x)) : [...s.containers, c] };
      });
    }

    case "deleteContainer": {
      const next = withActive(state, ctx, (s) => ({ ...s, containers: s.containers.filter((c) => c.id !== action.id) }));
      if (state.ui.selectedContainerId !== action.id) return next;
      return { ...next, ui: { ...next.ui, selectedContainerId: null, focusField: null, dragPreview: null } };
    }

    case "setContainers": {
      const next = withActive(state, ctx, (s) => ({ ...s, containers: action.containers }));
      const sel = next.ui.selectedContainerId;
      if (sel === null || action.containers.some((c) => c.id === sel)) return next;
      return { ...next, ui: { ...next.ui, selectedContainerId: null, focusField: null } };
    }

    case "setMonthOverride":
      return withActive(state, ctx, (s) => {
        const overrides = { ...s.monthOverrides };
        const o = cleanOverride(action.override);
        if (o) overrides[action.month] = o;
        else delete overrides[action.month];
        return { ...s, monthOverrides: overrides };
      });

    case "setInitialStock":
      return withActive(state, ctx, (s) => ({ ...s, initialStock: action.lots }));

    case "newScenario": {
      const s = createDefaultScenario(ctx.today, { id: ctx.newId(), now: ctx.now });
      return withScenario(state, [...state.scenarios, s], s.id);
    }

    case "duplicateScenario": {
      const src = state.scenarios.find((s) => s.id === action.id);
      if (!src) return state;
      const taken = new Set(state.scenarios.map((s) => s.name).filter((n): n is string => !!n));
      const copy: Scenario = {
        ...structuredClone(src),
        id: ctx.newId(),
        name: uniqueName(src.name, taken, "(copy)"),
        createdAt: ctx.now,
        updatedAt: ctx.now,
      };
      if (!copy.name) delete copy.name;
      return withScenario(state, [...state.scenarios, copy], copy.id);
    }

    case "renameScenario": {
      const name = action.final ? action.name.trim() : action.name;
      const scenarios = state.scenarios.map((s) => {
        if (s.id !== action.id) return s;
        const next: Scenario = { ...s, updatedAt: ctx.now };
        if (name) next.name = name;
        else delete next.name;
        return next;
      });
      return { ...state, scenarios };
    }

    case "finishRename": {
      const s = state.scenarios.find((x) => x.id === action.id);
      if (!s || s.name === undefined || s.name === s.name.trim()) return state;
      return reducer(state, { type: "renameScenario", id: action.id, name: s.name, final: true }, ctx);
    }

    case "deleteScenario": {
      const rest = state.scenarios.filter((s) => s.id !== action.id);
      if (rest.length === state.scenarios.length) return state;
      if (rest.length === 0) {
        const s = createDefaultScenario(ctx.today, { id: ctx.newId(), now: ctx.now });
        return withScenario(state, [s], s.id);
      }
      const activeId = action.id === state.activeId ? rest[0].id : state.activeId;
      return withScenario(state, rest, activeId);
    }

    case "setActive":
      if (!state.scenarios.some((s) => s.id === action.id)) return state;
      return withScenario(state, state.scenarios, action.id);

    case "addScenarios": {
      if (action.scenarios.length === 0) return state;
      return withScenario(state, [...state.scenarios, ...action.scenarios], action.scenarios[0].id);
    }

    case "reset": {
      const s = createDefaultScenario(ctx.today, { id: ctx.newId(), now: ctx.now });
      return { status: "ready", scenarios: [s], activeId: s.id, ui: initialUi };
    }

    case "selectContainer":
      return {
        ...state,
        ui: {
          ...state.ui,
          selectedContainerId: action.id,
          focusField: action.focusField ?? null,
          focusSeq: action.focusField ? state.ui.focusSeq + 1 : state.ui.focusSeq,
          selectedStockEvent: null,
        },
      };

    case "selectStockEvent":
      return { ...state, ui: { ...state.ui, selectedStockEvent: action.event, selectedContainerId: null, focusField: null } };

    case "deselect":
      return { ...state, ui: { ...state.ui, selectedContainerId: null, focusField: null, selectedStockEvent: null } };

    case "setViewRange":
      return { ...state, ui: { ...state.ui, viewRange: action.range } };

    case "setDragPreview":
      return { ...state, ui: { ...state.ui, dragPreview: action.container } };

    case "commitDrag": {
      const preview = state.ui.dragPreview;
      if (!preview) return state;
      const next = reducer(state, { type: "upsertContainer", container: preview }, ctx);
      return { ...next, ui: { ...next.ui, dragPreview: null } };
    }
  }
}

/** The active scenario with the drag preview swapped in, for the simulation. */
export function previewScenario(scenario: Scenario, preview: Container | null): Scenario {
  if (!preview) return scenario;
  return { ...scenario, containers: scenario.containers.map((c) => (c.id === preview.id ? preview : c)) };
}

