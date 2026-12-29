import { VEHICLES, vehicleExamples } from "@/features/quote/options";
import type { FormErrors, QuoteForm } from "@/features/quote/flow";
import { Field, FieldError, Tag } from "./ui";
import { VEHICLE_ICONS } from "./icons";

export interface StepProps {
  form: QuoteForm;
  set: (patch: Partial<QuoteForm>) => void;
  errors: FormErrors;
}

/** Step 2: vehicle category (required) and an optional make/model. Nothing else is asked. */
export function StepVehicle({ form, set, errors }: StepProps) {
  return (
    <div className="space-y-8">
      <fieldset
        data-field="vehicle"
        aria-describedby={errors.vehicle ? "vehicle-err" : "vehicle-hint"}
      >
        <legend className="text-[1.0625rem] font-semibold text-ink">
          What type of vehicle do you have?
          <Tag kind="Required" />
        </legend>
        <p id="vehicle-hint" className="mt-0.5 text-sm text-muted-ink">
          Pick the closest match, or “Other / Not sure”.
        </p>
        <FieldError id="vehicle-err" msg={errors.vehicle} />
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {VEHICLES.map((v) => {
            const Icon = VEHICLE_ICONS[v.id];
            const checked = form.vehicle === v.id;
            return (
              <label
                key={v.id}
                className={`pick relative flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-2.5 text-center transition-colors duration-(--motion-fast) has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-deep ${checked ? "border-teal-deep bg-teal-deep/[0.07] font-semibold text-ink shadow-[inset_0_0_0_2px_var(--teal-deep)]" : "border-input bg-white text-ink hover:border-ink"} ${v.id === "other" ? "col-span-2 sm:col-span-1" : ""}`}
              >
                <input
                  type="radio"
                  name="vehicle"
                  value={v.id}
                  checked={checked}
                  onChange={() => set({ vehicle: v.id })}
                  aria-label={v.label}
                  aria-describedby={vehicleExamples(v.id) ? `vehicle-ex-${v.id}` : undefined}
                  className="sr-only"
                />
                <span className={`scale-125 py-1 ${checked ? "text-teal-deep" : "text-slate"}`}>
                  <Icon />
                </span>
                <span className="text-[0.95rem] leading-tight">{v.label}</span>
                {vehicleExamples(v.id) && (
                  <span
                    id={`vehicle-ex-${v.id}`}
                    className="text-xs leading-tight font-normal text-muted-ink"
                  >
                    {vehicleExamples(v.id)}
                  </span>
                )}
                {checked && (
                  <span
                    aria-hidden="true"
                    className="pop-in absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-teal-deep text-xs text-white"
                  >
                    ✓
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field
        id="make-model"
        label="Make and model"
        tag="Optional"
        error={errors.makeModel}
        hint="For example, Ford F-150. Helps Bob prepare; you can skip it. It does not change the price you will see next."
      >
        {(p) => (
          <input
            {...p}
            data-field="makeModel"
            type="text"
            value={form.makeModel}
            onChange={(e) => set({ makeModel: e.target.value })}
            placeholder="Ford F-150"
            autoComplete="off"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={80}
            className={`${p.className} max-w-md`}
          />
        )}
      </Field>
    </div>
  );
}
