// Input rules from docs/domain-model.md → Input rules, shared by every form. Pure.

export interface NumberRule {
  min?: number;
  max?: number;
  /** Strictly greater than `min`. */
  exclusiveMin?: boolean;
  integer?: boolean;
}

/** Returns an error message, or null when the value is allowed. */
export function checkNumber(value: number, rule: NumberRule): string | null {
  if (!Number.isFinite(value)) return "Not a number";
  if (rule.integer && !Number.isInteger(value)) return "Whole number only";
  if (rule.min !== undefined) {
    if (rule.exclusiveMin && value <= rule.min) return `Must be more than ${rule.min}`;
    if (!rule.exclusiveMin && value < rule.min) return `Must be ${rule.min} or more`;
  }
  if (rule.max !== undefined && value > rule.max) return `Must be ${rule.max} or less`;
  return null;
}

export const RULES = {
  /** Amounts, rates, safety stock weeks. */
  amount: { min: 0 },
  cartons: { min: 0, exclusiveMin: true },
  /** Template cartons may be 0 (auto-plan then adds nothing). */
  templateCartons: { min: 0 },
  fxRate: { min: 0, exclusiveMin: true },
  /** Shown as 0–100 %. */
  percent: { min: 0, max: 100 },
  leadDays: { min: 0, integer: true },
  offsetDays: { integer: true },
  horizonMonths: { min: 1, max: 36, integer: true },
} satisfies Record<string, NumberRule>;
