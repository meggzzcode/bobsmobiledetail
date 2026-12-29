import { quoteContent } from "@/content";
import { latestPreferredDate } from "@/shared/inquiry";
import { todayInGeorgia } from "@/features/quote/message";
import { Chip, Field, FieldError } from "./ui";
import type { StepProps } from "./StepVehicle";

/** Step 4: a preferred day and time. Both optional; the real time is agreed later. */
export function StepTime({ form, set, errors }: StepProps) {
  return (
    <fieldset data-field="date-group" className="space-y-4">
      <legend className="sr-only">Preferred date and time</legend>
      <p className="text-slate">
        Optional. Tell Bob what you'd like and you'll agree the real time together.
      </p>
      <Field id="date" label="Preferred date" tag="Optional" error={errors.date}>
        {(p) => (
          <input
            {...p}
            data-field="date"
            type="date"
            value={form.date}
            min={todayInGeorgia()}
            max={latestPreferredDate()}
            onChange={(e) => set({ date: e.target.value })}
            className={`${p.className} max-w-xs`}
          />
        )}
      </Field>
      <div
        role="radiogroup"
        aria-label="Preferred time"
        data-field="time"
        aria-describedby={errors.time ? "time-err" : undefined}
        className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2"
      >
        {quoteContent.timeWindows.map((w) => (
          <Chip
            key={w.id}
            type="radio"
            name="time"
            value={w.id}
            checked={form.time === w.id}
            onChange={() => set({ time: w.id })}
          >
            {w.label}
            {w.id !== "flexible" && (
              <span className="block text-xs font-normal text-muted-ink">{w.range}</span>
            )}
          </Chip>
        ))}
      </div>
      <FieldError id="time-err" msg={errors.time} />
      {(form.time || form.date) && (
        <button
          type="button"
          onClick={() => set({ time: "", date: "" })}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-slate underline underline-offset-4"
        >
          Clear date and time
        </button>
      )}
    </fieldset>
  );
}
