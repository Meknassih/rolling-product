"use client";

import { useState } from "react";
import type { ContainerTemplate, Scenario, Settings, StockLot } from "@/lib/engine/types";
import { RULES } from "@/lib/inputRules";
import { dispatch } from "@/lib/state/store";
import { Button, DateField, NumberField } from "@/components/ui/inputs";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2 rounded border border-border p-3">
      <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</legend>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">{children}</div>
    </fieldset>
  );
}

export default function SettingsPanel({ scenario }: { scenario: Scenario }) {
  const [open, setOpen] = useState(false);
  const s = scenario.settings;
  const t = s.containerTemplate;

  const set = (patch: Partial<Settings>) => dispatch({ type: "updateSettings", patch });
  const num =
    <K extends keyof Settings>(key: K) =>
    (v: number | undefined) => {
      if (v !== undefined) set({ [key]: v } as Partial<Settings>);
    };
  const tpl = (key: keyof ContainerTemplate) => (v: number | undefined) => {
    if (v !== undefined) set({ containerTemplate: { ...t, [key]: v } });
  };

  const lots = scenario.initialStock;
  const setLots = (next: StockLot[]) => dispatch({ type: "setInitialStock", lots: next });
  const setLot = (i: number, key: keyof StockLot) => (v: number | undefined) => {
    if (v !== undefined) setLots(lots.map((l, j) => (j === i ? { ...l, [key]: v } : l)));
  };

  return (
    <section className="rounded-lg border border-border bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-medium"
      >
        <span>Settings</span>
        <span className="text-muted" aria-hidden>
          {open ? "▾" : "▸"}
        </span>
      </button>

      {open && (
        <div className="grid grid-cols-1 gap-3 border-t border-border p-4 md:grid-cols-2 xl:grid-cols-3">
          <Group title="Plan">
            <DateField label="Start date" value={s.startDate} onChange={(startDate) => set({ startDate })} />
            <NumberField label="Horizon" unit="months" value={s.horizonMonths} rule={RULES.horizonMonths} digits={0} onChange={num("horizonMonths")} />
            <NumberField label="Starting cash" unit="€" value={s.startingCash} rule={RULES.amount} onChange={num("startingCash")} />
            <NumberField label="Target net cash flow / month" unit="€" value={s.targetMonthlyCashFlow} rule={RULES.amount} onChange={num("targetMonthlyCashFlow")} />
            <NumberField label="Monthly charges" unit="€" value={s.defaultMonthlyCharges} rule={RULES.amount} onChange={num("defaultMonthlyCharges")} />
            <NumberField label="Sales rate" unit="ctn/wk" value={s.defaultCartonsPerWeek} rule={RULES.amount} onChange={num("defaultCartonsPerWeek")} />
          </Group>

          <Group title="Money & stock">
            <NumberField label="FX rate (US$ per 1 €)" value={s.fxRate} rule={RULES.fxRate} digits={4} onChange={num("fxRate")} />
            <NumberField label="Safety stock" unit="weeks" value={s.safetyStockWeeks} rule={RULES.amount} onChange={num("safetyStockWeeks")} />
            <NumberField label="Customer payment" unit="days" value={s.customerPaymentDays} rule={RULES.leadDays} digits={0} onChange={num("customerPaymentDays")} />
          </Group>

          <Group title="Lead times & payments">
            <NumberField label="Production (order → departure)" unit="days" value={s.productionDays} rule={RULES.leadDays} digits={0} onChange={num("productionDays")} />
            <NumberField label="Transit (departure → arrival)" unit="days" value={s.transitDays} rule={RULES.leadDays} digits={0} onChange={num("transitDays")} />
            <NumberField label="Deposit" unit="%" value={s.depositPct} scale={100} rule={RULES.percent} onChange={num("depositPct")} />
            <NumberField label="Deposit offset (from order)" unit="days" value={s.depositOffsetDays} rule={RULES.offsetDays} digits={0} onChange={num("depositOffsetDays")} />
            <NumberField label="Balance offset (from departure)" unit="days" value={s.balanceOffsetDays} rule={RULES.offsetDays} digits={0} onChange={num("balanceOffsetDays")} />
            <NumberField label="Freight offset (from arrival)" unit="days" value={s.freightOffsetDays} rule={RULES.offsetDays} digits={0} onChange={num("freightOffsetDays")} />
            <NumberField label="Duty offset (from arrival)" unit="days" value={s.dutyOffsetDays} rule={RULES.offsetDays} digits={0} onChange={num("dutyOffsetDays")} />
          </Group>

          <Group title="Container template">
            <NumberField label="Cartons" value={t.cartons} rule={RULES.templateCartons} digits={0} onChange={tpl("cartons")} />
            <NumberField label="Product cost" unit="US$" value={t.productCostUsd} rule={RULES.amount} onChange={tpl("productCostUsd")} />
            <NumberField label="Freight" unit="€" value={t.freightEur} rule={RULES.amount} onChange={tpl("freightEur")} />
            <NumberField label="Duty" unit="€" value={t.dutyEur} rule={RULES.amount} onChange={tpl("dutyEur")} />
            <NumberField label="Sale price / carton" unit="€" value={t.salePricePerCarton} rule={RULES.amount} onChange={tpl("salePricePerCarton")} />
          </Group>

          <fieldset className="flex flex-col gap-2 rounded border border-border p-3 md:col-span-2">
            <legend className="px-1 text-xs font-medium uppercase tracking-wide text-muted">Initial stock</legend>
            {lots.length === 0 && <p className="text-sm text-muted">No stock on the start date.</p>}
            {lots.map((lot, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-3">
                <NumberField label={i === 0 ? "Cartons" : undefined} aria-label="Cartons" value={lot.cartons} rule={RULES.amount} digits={0} onChange={setLot(i, "cartons")} />
                <NumberField label={i === 0 ? "Sale price / carton" : undefined} aria-label="Sale price per carton" unit="€" value={lot.salePricePerCarton} rule={RULES.amount} onChange={setLot(i, "salePricePerCarton")} />
                <NumberField label={i === 0 ? "Landed cost / carton" : undefined} aria-label="Landed cost per carton" unit="€" value={lot.landedCostPerCarton} rule={RULES.amount} onChange={setLot(i, "landedCostPerCarton")} />
                <Button variant="ghost" aria-label={`Remove lot ${i + 1}`} onClick={() => setLots(lots.filter((_, j) => j !== i))}>
                  ✕
                </Button>
              </div>
            ))}
            <div>
              <Button
                onClick={() =>
                  setLots([...lots, { cartons: 0, salePricePerCarton: t.salePricePerCarton, landedCostPerCarton: 0 }])
                }
              >
                + Add lot
              </Button>
            </div>
          </fieldset>
        </div>
      )}
    </section>
  );
}
