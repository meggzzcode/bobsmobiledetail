import { useMemo, useState } from "react";
import {
  CALC_FIELDS,
  CALC_NOTE,
  FIELD_SPECS,
  runCalculator,
  type CalcField,
  type CalcRaw,
  type CalcResult,
  type Scenario,
} from "../calculator";
import type { ToolkitPack } from "../types";

const usd = (n: number) =>
  (n < 0 ? "-" : "") +
  "$" +
  Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const GROUPS: { title: string; fields: CalcField[] }[] = [
  { title: "Customers and income", fields: ["vehicles", "avgPrice"] },
  {
    title: "Costs",
    fields: ["suppliesPerVehicle", "travelExpense", "laborCost", "otherExpenses"],
  },
  {
    title: "Time",
    fields: ["minutesPerVehicle", "setupMinutes", "travelAdminMinutes", "availableHours"],
  },
  { title: "Your goal", fields: ["targetHourly"] },
];

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="text-sm text-slate/90">{k}</dt>
      <dd
        className={`text-right ${strong ? "font-display text-2xl font-bold text-ink" : "font-semibold text-ink"}`}
      >
        {v}
      </dd>
    </div>
  );
}

function ScenarioList({ s }: { s: Scenario }) {
  return (
    <dl className="divide-y divide-line-light">
      <Row k="Estimated revenue" v={usd(s.revenue)} />
      <Row k="Estimated total expenses" v={usd(s.expenses)} />
      <Row k="Estimated operating profit" v={usd(s.profit)} strong />
      <Row k="Estimated total hours" v={`${s.hours} h`} />
      <Row
        k="Estimated effective hourly earnings"
        v={s.hourly === null ? "n/a" : `${usd(s.hourly)}/h`}
        strong
      />
    </dl>
  );
}

export function Results({ r, target }: { r: CalcResult; target: number }) {
  return (
    <div className="space-y-3" data-testid="calc-results">
      <p className="inline-block rounded-full border border-dashed border-pink-deep/60 px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider text-pink-deep">
        Estimate
      </p>
      <ScenarioList s={r.overCapacity ? r.capped : r.expected} />
      {r.overCapacity && (
        <p role="alert" className="rounded-md border-2 border-destructive p-3 text-sm text-ink">
          Your expected vehicles exceed what fits in the hours available. The numbers above use{" "}
          <strong>{r.cappedVehicles}</strong> vehicle{r.cappedVehicles === 1 ? "" : "s"} (capacity),
          not {r.expected.vehicles}.
        </p>
      )}
      <dl className="divide-y divide-line-light">
        <Row
          k="Estimated service capacity"
          v={`${r.capacity} vehicle${r.capacity === 1 ? "" : "s"}`}
        />
        <Row
          k="Estimated minimum vehicles to reach your target"
          v={r.minViable.achievable ? String(r.minViable.vehicles) : "Not reachable"}
        />
      </dl>
      <p className="text-sm text-ink">{r.minViable.message}</p>
      <p className="text-sm text-slate/80">
        {r.meetsTarget
          ? `At these numbers the estimate meets your ${usd(target)}/h target.`
          : `At these numbers the estimate is below your ${usd(target)}/h target.`}
      </p>
    </div>
  );
}

export function CalculatorTab({ pack }: { pack: ToolkitPack }) {
  const d = pack.calculatorDefaults;
  const [raw, setRaw] = useState<CalcRaw>(() =>
    Object.fromEntries(CALC_FIELDS.map((f) => [f, String(d[f])])),
  );
  const out = useMemo(() => runCalculator(raw), [raw]);
  const errors = out.ok ? {} : out.errors;
  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-line-light bg-white p-3 text-sm text-slate/90">
        <strong>Example numbers.</strong> Replace them with your own. Nothing you type here is saved
        or sent.
      </p>

      <div className="md:sticky md:top-16 z-10 rounded-lg border border-ink/20 bg-white p-4 shadow-sm">
        {out.ok ? (
          <Results r={out.result} target={out.inputs.targetHourly} />
        ) : (
          <p role="status" className="text-sm text-slate/90">
            Fix the highlighted fields to see an estimate.
          </p>
        )}
        <p className="mt-3 text-xs font-semibold text-slate/90">{CALC_NOTE}</p>
      </div>

      {GROUPS.map((g) => (
        <fieldset
          key={g.title}
          className="space-y-3 rounded-lg border border-line-light bg-white p-4"
        >
          <legend className="px-1 font-display text-xl font-bold text-ink">{g.title}</legend>
          {g.fields.map((f) => {
            const spec = FIELD_SPECS[f];
            const err = errors[f];
            return (
              <div key={f}>
                <label htmlFor={`calc-${f}`} className="block text-sm font-semibold text-ink">
                  {spec.label}
                  {spec.unit === "money" ? " ($)" : ""}
                </label>
                <input
                  id={`calc-${f}`}
                  inputMode={spec.integer ? "numeric" : "decimal"}
                  autoComplete="off"
                  value={raw[f] ?? ""}
                  aria-invalid={err ? true : undefined}
                  aria-describedby={err ? `calc-${f}-err` : undefined}
                  onChange={(e) => setRaw((r) => ({ ...r, [f]: e.target.value }))}
                  className={`mt-1 block min-h-12 w-full rounded-md border bg-white px-3 text-base ${err ? "border-destructive" : "border-ink/25"}`}
                />
                {err && (
                  <p id={`calc-${f}-err`} role="alert" className="mt-1 text-sm text-destructive">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
