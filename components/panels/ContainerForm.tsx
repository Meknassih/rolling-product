"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deriveContainer, sanitizeSettings } from "@/lib/engine/derive";
import type { Container, ContainerEventType, ContainerOverrides, PaymentType, Settings } from "@/lib/engine/types";
import { formatDay, formatEur, formatEur2, formatNumber } from "@/lib/format";
import { RULES, type NumberRule } from "@/lib/inputRules";
import { dispatch, useAppState } from "@/lib/state/store";
import { Button, DateField, NumberField, TextField } from "@/components/ui/inputs";
import ConfirmDialog from "./ConfirmDialog";

type OverrideKey = keyof ContainerOverrides;

/** Inner marker → the form field it focuses. */
const FOCUS_FIELD: Partial<Record<ContainerEventType, OverrideKey>> = {
  deposit: "depositOffsetDays",
  departure: "productionDays",
  balance: "balanceOffsetDays",
  freight: "freightOffsetDays",
  duty: "dutyOffsetDays",
};

interface OverrideSpec {
  key: OverrideKey;
  label: string;
  unit?: string;
  rule: NumberRule;
  digits?: number;
  scale?: number;
}

const OVERRIDES: OverrideSpec[] = [
  { key: "fxRate", label: "FX rate (US$ per 1 €)", rule: RULES.fxRate, digits: 4 },
  { key: "productionDays", label: "Production (order → departure)", unit: "days", rule: RULES.leadDays, digits: 0 },
  { key: "transitDays", label: "Transit (departure → arrival)", unit: "days", rule: RULES.leadDays, digits: 0 },
  { key: "depositPct", label: "Deposit", unit: "%", rule: RULES.percent, scale: 100 },
  { key: "depositOffsetDays", label: "Deposit offset (from order)", unit: "days", rule: RULES.offsetDays, digits: 0 },
  { key: "balanceOffsetDays", label: "Balance offset (from departure)", unit: "days", rule: RULES.offsetDays, digits: 0 },
  { key: "freightOffsetDays", label: "Freight offset (from arrival)", unit: "days", rule: RULES.offsetDays, digits: 0 },
  { key: "dutyOffsetDays", label: "Duty offset (from arrival)", unit: "days", rule: RULES.offsetDays, digits: 0 },
];

const PAYMENTS: { type: PaymentType; label: string }[] = [
  { type: "deposit", label: "Deposit" },
  { type: "balance", label: "Balance" },
  { type: "freight", label: "Freight" },
  { type: "duty", label: "Duty" },
];

function Section({ title, children, cols = 2 }: { title: string; children: React.ReactNode; cols?: 2 | 4 }) {
  return (
    <fieldset className="flex flex-col gap-2 rounded border border-border p-3">
      <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</legend>
      <div className={`grid gap-x-3 gap-y-2 ${cols === 4 ? "grid-cols-2 md:grid-cols-4" : "grid-cols-2"}`}>{children}</div>
    </fieldset>
  );
}

/** Editable form for the selected container. Edits apply live; the store debounces the save. */
export default function ContainerForm({ container, settings }: { container: Container; settings: Settings }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const s = useMemo(() => sanitizeSettings(settings), [settings]);
  const d = useMemo(() => deriveContainer(container, s), [container, s]);
  const focusField = useAppState((st) => st.ui.focusField);
  const focusSeq = useAppState((st) => st.ui.focusSeq);
  const refs = useRef<Partial<Record<OverrideKey, HTMLInputElement | null>>>({});

  // Clicking an inner marker focuses the matching field.
  useEffect(() => {
    const key = focusField ? FOCUS_FIELD[focusField] : undefined;
    const el = key ? refs.current[key] : null;
    if (el) {
      el.focus();
      el.select();
    }
  }, [focusField, focusSeq, container.id]);

  const update = (patch: Partial<Container>) => dispatch({ type: "upsertContainer", container: { ...container, ...patch } });
  const setRequired = (key: keyof Container) => (v: number | undefined) => {
    if (v !== undefined) update({ [key]: v });
  };
  const setOverride = (key: OverrideKey, v: number | undefined) => {
    const next: Container = { ...container };
    if (v === undefined) delete next[key];
    else next[key] = v;
    dispatch({ type: "upsertContainer", container: next });
  };

  const margin = container.salePricePerCarton - d.landedCostPerCarton;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          Container {container.label}
          {container.autoPlanned && <span className="rounded bg-marker-order/15 px-1.5 py-0.5 text-xs text-marker-order">Auto-planned</span>}
          {container.isLate && (
            <span className="rounded bg-negative/15 px-1.5 py-0.5 text-xs text-negative" title="Auto-plan had to order on the start date: a stock-out can't be avoided.">
              Late
            </span>
          )}
        </h2>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Delete container
          </Button>
          <Button variant="ghost" aria-label="Close" onClick={() => dispatch({ type: "deselect" })}>
            ✕
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <Section title="Container">
          <TextField label="Label" value={container.label} onChange={(label) => update({ label })} />
          <DateField label="Order date" value={container.orderDate} onChange={(orderDate) => update({ orderDate })} />
          <NumberField label="Cartons" value={container.cartons} rule={RULES.cartons} digits={0} onChange={setRequired("cartons")} />
          <NumberField label="Product cost" unit="US$" value={container.productCostUsd} rule={RULES.amount} onChange={setRequired("productCostUsd")} />
          <NumberField label="Freight" unit="€" value={container.freightEur} rule={RULES.amount} onChange={setRequired("freightEur")} />
          <NumberField label="Duty" unit="€" value={container.dutyEur} rule={RULES.amount} onChange={setRequired("dutyEur")} />
          <NumberField label="Sale price / carton" unit="€" value={container.salePricePerCarton} rule={RULES.amount} onChange={setRequired("salePricePerCarton")} />
        </Section>

        <Section title="Overrides (blank = settings default)">
          {OVERRIDES.map((o) => {
            const value = container[o.key];
            const def = s[o.key];
            return (
              <div key={o.key} className="flex items-end gap-1">
                <NumberField
                  className="flex-1"
                  label={o.label}
                  unit={o.unit}
                  optional
                  value={value}
                  scale={o.scale}
                  digits={o.digits ?? 2}
                  rule={o.rule}
                  placeholder={formatNumber(def * (o.scale ?? 1), o.digits ?? 4)}
                  inputRef={(el) => {
                    refs.current[o.key] = el;
                  }}
                  onChange={(v) => setOverride(o.key, v)}
                />
                <Button
                  variant="ghost"
                  className="mb-0.5 px-1.5"
                  title="Reset to default"
                  aria-label={`Reset ${o.label} to default`}
                  disabled={value === undefined}
                  onClick={() => setOverride(o.key, undefined)}
                >
                  ↺
                </Button>
              </div>
            );
          })}
        </Section>

        <Section title="Computed">
          <dl className="col-span-2 grid grid-cols-[auto_1fr_auto] gap-x-4 gap-y-1.5 text-sm" data-testid="computed">
            <dt className="text-muted">Departure</dt>
            <dd className="col-span-2">{d.valid ? formatDay(d.departureDay) : "–"}</dd>
            <dt className="text-muted">Arrival</dt>
            <dd className="col-span-2">{d.valid ? formatDay(d.arrivalDay) : "–"}</dd>
            {PAYMENTS.map((p) => (
              <div key={p.type} className="contents">
                <dt className="text-muted">{p.label}</dt>
                <dd className="text-muted">{d.valid ? formatDay(d.payments[p.type].day) : "–"}</dd>
                <dd className="text-right tabular-nums">{formatEur(d.payments[p.type].amount)}</dd>
              </div>
            ))}
            <dt className="text-muted">Landed cost / carton</dt>
            <dd />
            <dd className="text-right tabular-nums">{formatEur2(d.landedCostPerCarton)}</dd>
            <dt className="text-muted">Margin / carton</dt>
            <dd />
            <dd className={`text-right tabular-nums ${margin < 0 ? "text-negative" : "text-positive"}`}>{formatEur2(margin)}</dd>
          </dl>
        </Section>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete container ${container.label}?`}
        message="It is removed from this scenario. This can't be undone."
        confirmLabel="Delete"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          dispatch({ type: "deleteContainer", id: container.id });
        }}
      />
    </div>
  );
}
