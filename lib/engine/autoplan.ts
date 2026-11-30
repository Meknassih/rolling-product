// Auto-plan: order template containers as late as possible so stock never falls below the
// safety threshold. Pure, never throws. See docs/domain-model.md → Auto-plan.
import { monthKeysBetween, parseIso, toIso } from "./dates";
import { newId as defaultNewId, nextContainerLabel } from "./defaults";
import { cartonsPerWeek, sanitizeSettings, type MonthOverrides } from "./derive";
import { simulateDaily } from "./simulate";
import type { Container, Scenario } from "./types";

/** Guard against an endless loop. */
export const MAX_AUTO_CONTAINERS = 200;
const EPS = 1e-9;

export interface AutoPlanResult {
  /** Manual containers (unchanged, in their order) followed by the auto-planned ones. */
  containers: Container[];
  /** Average gap between consecutive order dates of every container in the result, in weeks. null with fewer than 2. */
  intervalWeeks: number | null;
  /** Number of containers auto-plan added. */
  added: number;
}

export interface AutoPlanOptions {
  /** Id generator, injectable for tests. */
  newId?: () => string;
}

/** Average order interval in weeks over the given containers, sorted by order date. */
export function averageOrderIntervalWeeks(containers: readonly Container[]): number | null {
  const days = containers
    .map((c) => parseIso(c.orderDate))
    .filter((d): d is number => d !== null)
    .sort((a, b) => a - b);
  if (days.length < 2) return null;
  return (days[days.length - 1] - days[0]) / (days.length - 1) / 7;
}

export function autoPlan(scenario: Scenario, opts: AutoPlanOptions = {}): AutoPlanResult {
  const makeId = opts.newId ?? defaultNewId;
  const s = sanitizeSettings(scenario?.settings ?? {});
  const overrides: MonthOverrides =
    scenario?.monthOverrides && typeof scenario.monthOverrides === "object" ? scenario.monthOverrides : {};
  const all = Array.isArray(scenario?.containers) ? scenario.containers : [];
  const containers: Container[] = all.filter((c) => c?.autoPlanned !== true);
  const done = (added: number): AutoPlanResult => ({
    containers,
    intervalWeeks: averageOrderIntervalWeeks(containers),
    added,
  });

  const template = s.containerTemplate;
  if (template.cartons <= EPS) return done(0);

  const startDay = parseIso(s.startDate) ?? 0;
  // Use the clamped settings for the end of the horizon, as the simulation does.
  const first = simulateDaily({ ...scenario, settings: s, containers });
  const months = monthKeysBetween(first.startDay, first.endDay);
  if (months.every((m) => cartonsPerWeek(m, s, overrides) <= 0)) return done(0);

  const threshold = first.safetyStock;
  const lead = s.productionDays + s.transitDays;
  let searchFrom = startDay;
  let sim = first;
  let added = 0;

  while (added < MAX_AUTO_CONTAINERS) {
    const breach = sim.daily.find((p) => p.day >= searchFrom && p.stock < threshold - EPS);
    if (!breach) break;

    let orderDay = breach.day - lead;
    let isLate = false;
    if (orderDay < startDay) {
      orderDay = startDay;
      isLate = true;
    }
    containers.push({
      id: makeId(),
      label: nextContainerLabel(containers),
      orderDate: toIso(orderDay),
      ...template,
      autoPlanned: true,
      isLate,
    });
    added++;

    // A late container arrives after the breach: look for the next one only after its arrival.
    searchFrom = orderDay + lead;
    sim = simulateDaily({ ...scenario, settings: s, containers });
  }

  return done(added);
}
