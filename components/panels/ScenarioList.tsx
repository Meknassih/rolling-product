"use client";

import { useEffect, useRef, useState } from "react";
import { simulate } from "@/lib/engine/simulate";
import type { ProjectionSummary, Scenario } from "@/lib/engine/types";
import { formatEur, formatTimeToTarget } from "@/lib/format";
import { dispatch } from "@/lib/state/store";
import { Button, TextField } from "@/components/ui/inputs";
import ConfirmDialog from "./ConfirmDialog";

// Summaries are cached per scenario object: a scenario only changes when it is replaced.
const summaries = new WeakMap<Scenario, ProjectionSummary>();
function summaryOf(s: Scenario): ProjectionSummary {
  let v = summaries.get(s);
  if (!v) {
    v = simulate(s).summary;
    summaries.set(s, v);
  }
  return v;
}

function formatUpdated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "–";
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ScenarioLabel({ scenario }: { scenario: Scenario }) {
  const s = summaryOf(scenario);
  const n = scenario.containers.length;
  return (
    <span className="flex min-w-0 flex-col text-left">
      <span className={`truncate text-sm font-medium ${s.timeToTarget ? "text-positive" : "text-text"}`}>{formatTimeToTarget(s.timeToTarget)}</span>
      <span className="truncate text-xs text-muted">
        {scenario.name ?? "Unnamed"} · {n} container{n === 1 ? "" : "s"} · min {formatEur(s.minBalance.value)} · {formatUpdated(scenario.updatedAt)}
      </span>
    </span>
  );
}

/** Scenario switcher: time to target as the main label; new, duplicate, rename, delete. */
export default function ScenarioList({ scenarios, activeId }: { scenarios: Scenario[]; activeId: string }) {
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Scenario | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const active = scenarios.find((s) => s.id === activeId);

  // Trim the name once editing ends (Done, Enter, closing the list).
  const renamingRef = useRef<string | null>(null);
  useEffect(() => {
    renamingRef.current = renaming;
  }, [renaming]);
  const finishRename = () => {
    if (renamingRef.current) dispatch({ type: "finishRename", id: renamingRef.current });
    setRenaming(null);
  };
  const close = () => {
    finishRename();
    setOpen(false);
  };

  // Close on outside click or Esc.
  useEffect(() => {
    if (!open) return;
    // Only refs, dispatch and state setters here: no stale scenario data.
    const close = () => {
      if (renamingRef.current) dispatch({ type: "finishRename", id: renamingRef.current });
      setRenaming(null);
      setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node) && !document.querySelector("dialog[open]")) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) close();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Scenarios"
        onClick={() => (open ? close() : setOpen(true))}
        className="flex w-80 items-center gap-2 rounded border border-border bg-surface-raised px-3 py-1.5 hover:border-muted"
      >
        {active && <ScenarioLabel scenario={active} />}
        <span className="ml-auto text-muted" aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="absolute left-0 top-full z-20 mt-1 flex w-[28rem] flex-col gap-1 rounded-lg border border-border bg-surface p-2 shadow-xl" role="menu">
          <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
            {scenarios.map((s) => (
              <li key={s.id} className={`flex items-center gap-2 rounded px-2 py-1.5 ${s.id === activeId ? "bg-surface-raised" : "hover:bg-surface-raised/60"}`}>
                {renaming === s.id ? (
                  <form
                    className="flex flex-1 items-end gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      finishRename();
                    }}
                  >
                    <TextField
                      className="flex-1"
                      label="Name"
                      value={s.name ?? ""}
                      placeholder="Unnamed"
                      onChange={(name) => dispatch({ type: "renameScenario", id: s.id, name })}
                    />
                    <Button type="submit">Done</Button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="min-w-0 flex-1"
                      onClick={() => {
                        dispatch({ type: "setActive", id: s.id });
                        close();
                      }}
                    >
                      <ScenarioLabel scenario={s} />
                    </button>
                    <Button variant="ghost" className="px-1.5 text-xs" onClick={() => setRenaming(s.id)} aria-label={`Rename ${s.name ?? "unnamed scenario"}`}>
                      Rename
                    </Button>
                    <Button variant="ghost" className="px-1.5 text-xs" onClick={() => dispatch({ type: "duplicateScenario", id: s.id })} aria-label={`Duplicate ${s.name ?? "unnamed scenario"}`}>
                      Duplicate
                    </Button>
                    <Button variant="ghost" className="px-1.5 text-xs hover:text-negative" onClick={() => setToDelete(s)} aria-label={`Delete ${s.name ?? "unnamed scenario"}`}>
                      Delete
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="border-t border-border pt-2">
            <Button onClick={() => dispatch({ type: "newScenario" })}>+ New scenario</Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.name ? `"${toDelete.name}"` : "this scenario"}?`}
        message="The scenario and its containers are removed. This can't be undone."
        confirmLabel="Delete"
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) dispatch({ type: "deleteScenario", id: toDelete.id });
          setToDelete(null);
        }}
      />
    </div>
  );
}
