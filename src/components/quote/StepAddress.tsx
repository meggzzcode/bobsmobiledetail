import { Field } from "./ui";
import type { StepProps } from "./StepVehicle";

/** Step 1: where the car is. Bob comes to it, so the full address is required. */
export function StepAddress({
  form,
  set,
  errors,
  requesting,
}: StepProps & { requesting?: string }) {
  return (
    <div className="space-y-3">
      {requesting && (
        <p data-testid="requesting" className="text-[0.95rem] text-slate">
          Requesting: <strong className="font-semibold text-ink">{requesting}</strong>
        </p>
      )}
      <p className="text-slate">Bob comes to you. Enter the address where the car will be.</p>
      <Field id="street" label="Street address" tag="Required" error={errors.street}>
        {(p) => (
          <input
            {...p}
            data-field="street"
            type="text"
            value={form.street}
            onChange={(e) => set({ street: e.target.value })}
            autoComplete="address-line1"
            autoCapitalize="words"
            enterKeyHint="next"
            maxLength={100}
          />
        )}
      </Field>
      <div className="grid grid-cols-1 gap-3 min-[23rem]:grid-cols-[minmax(0,1fr)_7rem] sm:grid-cols-[minmax(0,1fr)_9rem]">
        <Field id="city" label="City" tag="Required" error={errors.city}>
          {(p) => (
            <input
              {...p}
              data-field="city"
              type="text"
              value={form.city}
              onChange={(e) => set({ city: e.target.value })}
              autoComplete="address-level2"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={60}
            />
          )}
        </Field>
        <Field id="zip" label="ZIP" tag="Required" error={errors.zip}>
          {(p) => (
            <input
              {...p}
              data-field="zip"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{5}"
              value={form.zip}
              onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "").slice(0, 5) })}
              autoComplete="postal-code"
              enterKeyHint="next"
              maxLength={5}
              aria-label="ZIP code"
            />
          )}
        </Field>
      </div>
      <p className="text-sm text-muted-ink">
        Used only for your request, including any travel fee in your estimate.
      </p>
    </div>
  );
}
