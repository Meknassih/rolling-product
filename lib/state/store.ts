// External store for the app state. React reads it with useSyncExternalStore.
import { useSyncExternalStore } from "react";
import { newId } from "@/lib/engine/defaults";
import { toIso } from "@/lib/engine/dates";
import { initialState, reducer, type Action, type AppState, type Ctx } from "./reducer";

type Listener = () => void;

export interface Store {
  getState(): AppState;
  dispatch(action: Action): void;
  subscribe(listener: Listener): () => void;
}

/** Today as an ISO date, in UTC like the engine. */
export function todayIso(): string {
  return toIso(Math.floor(Date.now() / 86_400_000));
}

function realCtx(): Ctx {
  return { now: new Date().toISOString(), today: todayIso(), newId };
}

export function createStore(initial: AppState = initialState, ctx: () => Ctx = realCtx): Store {
  let state = initial;
  const listeners = new Set<Listener>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = reducer(state, action, ctx());
      if (next === state) return;
      state = next;
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The single app store. */
export const store = createStore();

export const dispatch = (action: Action) => store.dispatch(action);

const serverSnapshot = () => initialState;

/** Subscribes to a slice of the state. The selector must return a stable value for unchanged input. */
export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    store.subscribe,
    () => selector(store.getState()),
    () => selector(serverSnapshot()),
  );
}
