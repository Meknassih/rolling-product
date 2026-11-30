"use client";

import { useMemo } from "react";
import { horizonEndDay, monthKeysBetween, parseIso } from "@/lib/engine/dates";
import { sanitizeSettings } from "@/lib/engine/derive";
import type { MonthlyRow, Scenario } from "@/lib/engine/types";
import { formatEur, formatMonth, formatNumber, formatSignedEur } from "@/lib/format";
import { RULES } from "@/lib/inputRules";
import { dispatch } from "@/lib/state/store";
import { NumberField } from "@/components/ui/inputs";

/** One row per horizon month: charges and cartons/week overrides. Blank = default. */
export default function MonthOverridesTable({ scenario, monthly }: { scenario: Scenario; monthly?: MonthlyRow[] }) {
  const s = sanitizeSettings(scenario.settings);
  const start = parseIso(s.startDate) ?? 0;
  const months = useMemo(() => monthKeysBetween(start, horizonEndDay(start, s.horizonMonths)), [start, s.horizonMonths]);
  const rowsByMonth = useMemo(() => new Map((monthly ?? []).map((r) => [r.month, r])), [monthly]);

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-sm font-medium">Monthly overrides</h2>
      <p className="text-xs text-muted">Leave a cell blank to use the default from the settings.</p>
      <div className="max-h-[28rem] overflow-y-auto rounded border border-border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-raised text-xs text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">Month</th>
              <th className="px-3 py-2 text-left font-medium">Charges</th>
              <th className="px-3 py-2 text-left font-medium">Cartons / week</th>
              <th className="px-3 py-2 text-right font-medium">Net cash flow</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => {
              const o = scenario.monthOverrides[m] ?? {};
              const row = rowsByMonth.get(m);
              return (
                <tr key={m} className="border-t border-border">
                  <td className="px-3 py-1.5 whitespace-nowrap">{formatMonth(m)}</td>
                  <td className="px-3 py-1.5">
                    <NumberField
                      aria-label={`Charges ${formatMonth(m)}`}
                      optional
                      unit="€"
                      value={o.charges}
                      placeholder={formatEur(s.defaultMonthlyCharges)}
                      rule={RULES.amount}
                      onChange={(charges) => dispatch({ type: "setMonthOverride", month: m, override: { ...o, charges } })}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <NumberField
                      aria-label={`Cartons per week ${formatMonth(m)}`}
                      optional
                      value={o.cartonsPerWeek}
                      placeholder={formatNumber(s.defaultCartonsPerWeek)}
                      rule={RULES.amount}
                      onChange={(cartonsPerWeek) =>
                        dispatch({ type: "setMonthOverride", month: m, override: { ...o, cartonsPerWeek } })
                      }
                    />
                  </td>
                  <td
                    className={`px-3 py-1.5 text-right tabular-nums ${
                      row ? (row.vsTarget >= 0 ? "text-positive" : "text-negative") : "text-muted"
                    }`}
                  >
                    {row ? formatSignedEur(row.netCashFlow) : "–"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
