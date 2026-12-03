/**
 * Partnership service-day calculator. Pure functions; never throw. Every output is an ESTIMATE.
 * Money is rounded to cents, hours to two decimals.
 */

export const CALC_FIELDS = [
  "vehicles",
  "avgPrice",
  "suppliesPerVehicle",
  "travelExpense",
  "laborCost",
  "otherExpenses",
  "minutesPerVehicle",
  "setupMinutes",
  "travelAdminMinutes",
  "availableHours",
  "targetHourly",
] as const;
export type CalcField = (typeof CALC_FIELDS)[number];
export type CalcInputs = Record<CalcField, number>;
export type CalcRaw = Partial<Record<CalcField, string>>;
export type CalcErrors = Partial<Record<CalcField, string>>;

export const CALC_NOTE =
  "Projected numbers are estimates, not recorded results — actual revenue comes only from completed services you record.";

interface FieldSpec {
  label: string;
  max: number;
  integer?: boolean;
  positive?: boolean;
  unit: "money" | "minutes" | "hours" | "count";
}
export const FIELD_SPECS: Record<CalcField, FieldSpec> = {
  vehicles: { label: "Expected vehicles", max: 500, integer: true, positive: true, unit: "count" },
  avgPrice: { label: "Average service price", max: 5000, positive: true, unit: "money" },
  suppliesPerVehicle: { label: "Supplies per vehicle", max: 5000, unit: "money" },
  travelExpense: { label: "Travel expense", max: 100000, unit: "money" },
  laborCost: { label: "Labor cost", max: 100000, unit: "money" },
  otherExpenses: { label: "Other expenses", max: 100000, unit: "money" },
  minutesPerVehicle: {
    label: "Service time per vehicle (minutes)",
    max: 1440,
    positive: true,
    unit: "minutes",
  },
  setupMinutes: { label: "Setup and teardown (minutes)", max: 1440, unit: "minutes" },
  travelAdminMinutes: { label: "Travel and admin (minutes)", max: 1440, unit: "minutes" },
  availableHours: { label: "Hours available", max: 100, positive: true, unit: "hours" },
  targetHourly: { label: "Target hourly earnings", max: 1000, unit: "money" },
};

export const roundMoney = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const round2 = roundMoney;

/** Field-level validation of raw text. Rejects empty, NaN, non-finite, negative, zero where not allowed, absurd values. */
export function parseCalcInputs(
  raw: CalcRaw,
): { ok: true; inputs: CalcInputs } | { ok: false; errors: CalcErrors } {
  const errors: CalcErrors = {};
  const out = {} as CalcInputs;
  for (const f of CALC_FIELDS) {
    const spec = FIELD_SPECS[f];
    const text = (raw[f] ?? "").toString().trim().replace(/^\$/, "").replace(/,/g, "");
    if (text === "") {
      errors[f] = `Enter ${spec.label.toLowerCase()}.`;
      continue;
    }
    const n = Number(text);
    if (!Number.isFinite(n)) errors[f] = "Enter a number.";
    else if (n < 0) errors[f] = "Can't be negative.";
    else if (spec.positive && n === 0) errors[f] = "Must be more than zero.";
    else if (spec.integer && !Number.isInteger(n)) errors[f] = "Use a whole number.";
    else if (n > spec.max) errors[f] = `That looks too high (up to ${spec.max}).`;
    else out[f] = n;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, inputs: out };
}

export interface Scenario {
  vehicles: number;
  revenue: number;
  expenses: number;
  profit: number;
  hours: number;
  /** null when no hours are spent at all. */
  hourly: number | null;
}

export function scenario(i: CalcInputs, vehicles: number): Scenario {
  const revenue = vehicles * i.avgPrice;
  const expenses =
    vehicles * i.suppliesPerVehicle + i.travelExpense + i.laborCost + i.otherExpenses;
  const profit = revenue - expenses;
  const hours = (i.setupMinutes + i.travelAdminMinutes + vehicles * i.minutesPerVehicle) / 60;
  return {
    vehicles,
    revenue: round2(revenue),
    expenses: round2(expenses),
    profit: round2(profit),
    hours: round2(hours),
    hourly: hours > 0 ? round2(profit / hours) : null,
  };
}

export interface MinViable {
  achievable: boolean;
  /** Smallest vehicle count meeting the target; null when unachievable. */
  vehicles: number | null;
  exceedsCapacity: boolean;
  message: string;
}

export function minimumViable(i: CalcInputs, capacity: number): MinViable {
  const m = i.avgPrice - i.suppliesPerVehicle; // margin per vehicle before fixed costs
  const h = i.minutesPerVehicle / 60; // hours per vehicle
  const H0 = (i.setupMinutes + i.travelAdminMinutes) / 60; // fixed hours
  const F = i.travelExpense + i.laborCost + i.otherExpenses; // fixed costs
  const T = i.targetHourly;
  const d = m - T * h; // what each extra vehicle adds beyond the target
  const rhs = F + T * H0; // what the fixed costs and fixed hours require
  const EPS = 1e-9;
  let n: number;
  if (d <= EPS) {
    if (Math.abs(d) <= EPS && rhs <= EPS) n = 1;
    else
      return {
        achievable: false,
        vehicles: null,
        exceedsCapacity: false,
        message:
          "Unachievable at these numbers (each vehicle earns less than your target per hour).",
      };
  } else {
    n = Math.max(1, Math.ceil(rhs / d - EPS));
  }
  const exceeds = n > capacity;
  return {
    achievable: true,
    vehicles: n,
    exceedsCapacity: exceeds,
    message: exceeds
      ? `You would need ${n} vehicle${n === 1 ? "" : "s"}, but only ${capacity} fit in the hours available.`
      : `About ${n} vehicle${n === 1 ? "" : "s"} would meet your target hourly earnings.`,
  };
}

export interface CalcResult {
  /** Uses the expected vehicle count as entered. */
  expected: Scenario;
  capacity: number;
  overCapacity: boolean;
  cappedVehicles: number;
  /** Same numbers recomputed with vehicles capped to capacity. */
  capped: Scenario;
  minViable: MinViable;
  meetsTarget: boolean;
}

export function calculate(i: CalcInputs): CalcResult {
  const usableMinutes = Math.max(0, i.availableHours * 60 - i.setupMinutes - i.travelAdminMinutes);
  const capacity = Math.floor(usableMinutes / i.minutesPerVehicle + 1e-9);
  const cappedVehicles = Math.min(i.vehicles, capacity);
  const expected = scenario(i, i.vehicles);
  const capped = scenario(i, cappedVehicles);
  const basis = i.vehicles > capacity ? capped : expected;
  return {
    expected,
    capacity,
    overCapacity: i.vehicles > capacity,
    cappedVehicles,
    capped,
    minViable: minimumViable(i, capacity),
    meetsTarget: basis.hourly !== null && basis.hourly >= i.targetHourly,
  };
}

export type CalcOutcome =
  { ok: true; inputs: CalcInputs; result: CalcResult } | { ok: false; errors: CalcErrors };

/** Parse + validate + calculate. Never throws. */
export function runCalculator(raw: CalcRaw): CalcOutcome {
  try {
    const parsed = parseCalcInputs(raw);
    if (!parsed.ok) return parsed;
    return { ok: true, inputs: parsed.inputs, result: calculate(parsed.inputs) };
  } catch {
    return { ok: false, errors: { vehicles: "Something went wrong. Check the numbers." } };
  }
}
