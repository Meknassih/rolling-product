"use client";

import { useRef, useState } from "react";
import { autoPlan } from "@/lib/engine/autoplan";
import { toIso } from "@/lib/engine/dates";
import { newId } from "@/lib/engine/defaults";
import { sanitizeSettings } from "@/lib/engine/derive";
import type { Projection, Scenario } from "@/lib/engine/types";
import { formatNumber } from "@/lib/format";
import { wipeAll } from "@/lib/state/persist";
import { canAddContainer, type ViewRange } from "@/lib/state/reducer";
import { dispatch, store, todayIso } from "@/lib/state/store";
import { buildExport, exportFileName, parseImport } from "@/lib/storage/importExport";
import type { FieldError } from "@/lib/storage/schema";
import { clampRange, fullRange, viewBounds } from "@/lib/timeline/view";
import { Button } from "@/components/ui/inputs";
import ConfirmDialog from "./ConfirmDialog";
import ScenarioList from "./ScenarioList";

interface AutoPlanInfo {
  scenarioId: string;
  intervalWeeks: number | null;
  added: number;
  late: number;
}

interface Props {
  scenarios: Scenario[];
  scenario: Scenario;
  projection: Projection;
  viewRange: ViewRange | null;
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Toolbar({ scenarios, scenario, projection, viewRange }: Props) {
  const [plan, setPlan] = useState<AutoPlanInfo | null>(null);
  const [importErrors, setImportErrors] = useState<FieldError[] | null>(null);
  const [importInfo, setImportInfo] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const s = sanitizeSettings(scenario.settings);
  const { startDay, endDay } = projection;
  const view = viewRange ? clampRange(viewRange, viewBounds(startDay, endDay)) : fullRange(startDay, endDay);
  const req = projection.summary.requiredCartonsPerWeek;
  const shownPlan = plan?.scenarioId === scenario.id ? plan : null;

  function addContainer() {
    dispatch({ type: "addContainer", orderDate: toIso(Math.floor((view.start + view.end) / 2)) });
  }

  function runAutoPlan() {
    const r = autoPlan(scenario);
    dispatch({ type: "setContainers", containers: r.containers });
    setPlan({ scenarioId: scenario.id, intervalWeeks: r.intervalWeeks, added: r.added, late: r.containers.filter((c) => c.isLate).length });
  }

  function exportJson() {
    const file = buildExport(store.getState().scenarios, new Date().toISOString());
    download(exportFileName(todayIso()), JSON.stringify(file, null, 2));
  }

  async function importJson(file: File) {
    const r = parseImport(await file.text(), store.getState().scenarios, newId);
    if (!r.ok) {
      setImportErrors(r.errors);
      return;
    }
    dispatch({ type: "addScenarios", scenarios: r.scenarios });
    setImportInfo(`Imported ${r.scenarios.length} scenario${r.scenarios.length === 1 ? "" : "s"}.`);
    setTimeout(() => setImportInfo(null), 4000);
  }

  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2">
      <h1 className="mr-1 text-base font-semibold">Rolling Product</h1>
      <ScenarioList scenarios={scenarios} activeId={scenario.id} />

      <div className="flex items-center gap-2">
        <Button
          onClick={addContainer}
          disabled={!canAddContainer(scenario)}
          title={canAddContainer(scenario) ? "Add a template container ordered at the center of the view" : "Set the container template's cartons in the settings first"}
        >
          + Add container
        </Button>
        <Button onClick={runAutoPlan} title="Replace the auto-planned containers with a plan that keeps stock above the safety level, ordering as late as possible">
          Auto-plan
        </Button>
      </div>

      <div className="flex flex-col text-xs leading-tight" data-testid="autoplan-info">
        {shownPlan && (
          <span>
            {shownPlan.added === 0
              ? "No container needed"
              : shownPlan.intervalWeeks !== null
                ? `Order every ${formatNumber(shownPlan.intervalWeeks, 1)} weeks`
                : `${shownPlan.added} container planned`}
            {shownPlan.late > 0 && <span className="text-negative"> · {shownPlan.late} late (stock-out unavoidable)</span>}
          </span>
        )}
        <span className="text-muted">
          Required{" "}
          <span className={req === "unreachable" || req > s.defaultCartonsPerWeek ? "text-negative" : "text-positive"}>
            {req === "unreachable" ? "unreachable" : `${formatNumber(req, 1)} ctn/wk`}
          </span>{" "}
          vs current {formatNumber(s.defaultCartonsPerWeek, 1)} ctn/wk
        </span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        {importInfo && <span className="text-xs text-positive">{importInfo}</span>}
        <Button onClick={exportJson}>Export JSON</Button>
        <Button onClick={() => fileRef.current?.click()}>Import JSON</Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          data-testid="import-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void importJson(f);
          }}
        />
        <Button variant="danger" onClick={() => setConfirmWipe(true)}>
          Wipe all data
        </Button>
      </div>

      <ConfirmDialog
        open={importErrors !== null}
        title="Import failed"
        danger={false}
        showCancel={false}
        confirmLabel="OK"
        message={
          <div className="flex flex-col gap-2">
            <p>Nothing was imported. These fields are invalid:</p>
            <ul className="max-h-64 overflow-y-auto font-mono text-xs" data-testid="import-errors">
              {importErrors?.map((e, i) => (
                <li key={i}>
                  <span className="text-negative">{e.path || "(root)"}</span>: {e.message}
                </li>
              ))}
            </ul>
          </div>
        }
        onCancel={() => setImportErrors(null)}
        onConfirm={() => setImportErrors(null)}
      />

      <ConfirmDialog
        open={confirmWipe}
        title="Wipe all data?"
        message="Every scenario is deleted from this browser and the app restarts with one empty scenario. Export first if you want a copy."
        confirmLabel="Wipe everything"
        onCancel={() => setConfirmWipe(false)}
        onConfirm={() => {
          setConfirmWipe(false);
          void wipeAll(store);
        }}
      />
    </header>
  );
}
