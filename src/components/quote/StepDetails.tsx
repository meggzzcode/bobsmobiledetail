import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { quoteContent } from "@/content";
import { CONTACT_LABELS, type QuoteForm } from "@/features/quote/flow";
import { latestPreferredDate, CONTACT_PREFERENCES } from "@/shared/inquiry";
import { todayInGeorgia } from "@/features/quote/message";
import { Field, FieldError, INPUT, INPUT_ERR, Tag, Tile } from "./ui";
import type { StepProps } from "./StepVehicle";

interface Props extends StepProps {
  /** Concise travel text for the entered ZIP (from the configured policy). */
  travelText: string;
}

/** Step 3 fields: where, when, who. The compact request summary and the send button follow in the page. */
export function StepDetails({ form, set, errors, travelText }: Props) {
  // A refused note must be visible: the panel opens whenever the server flagged it.
  const [notesOpen, setNotesOpen] = useState(form.notes.trim() !== "" || !!errors.notes);
  const today = todayInGeorgia();
  return (
    <div className="space-y-9">
      <section aria-labelledby="where-h" className="space-y-4">
        <h3 id="where-h" className="font-display text-2xl font-bold text-ink">
          Where is the vehicle?
        </h3>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_9rem]">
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
          <Field id="zip" label="ZIP code" tag="Required" error={errors.zip}>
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
              />
            )}
          </Field>
        </div>
        <p className="text-sm text-muted-ink">City and ZIP only. No street address is needed.</p>
        <p data-testid="travel-note" className="text-sm text-slate">
          {travelText}
        </p>
      </section>

      <fieldset className="space-y-3" data-field="date-group">
        <legend className="font-display text-2xl font-bold text-ink">When works for you?</legend>
        <p className="text-sm text-muted-ink">
          Optional. This is a preference only, not a booking. Bob confirms the real time with you.
        </p>
        <Field id="date" label="Preferred date" tag="Optional" error={errors.date}>
          {(p) => (
            <input
              {...p}
              data-field="date"
              type="date"
              value={form.date}
              min={today}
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
          className="grid gap-2 sm:grid-cols-2"
        >
          {quoteContent.timeWindows.map((w) => (
            <Tile
              key={w.id}
              type="radio"
              name="time"
              value={w.id}
              checked={form.time === w.id}
              onChange={() => set({ time: w.id })}
            >
              {w.label}
              {w.id !== "flexible" && (
                <span className="block text-sm font-normal text-muted-ink">{w.range}</span>
              )}
            </Tile>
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

      <section aria-labelledby="who-h" className="space-y-4">
        <h3 id="who-h" className="font-display text-2xl font-bold text-ink">
          How can Bob reach you?
        </h3>
        <p className="text-sm text-muted-ink">{quoteContent.contactNote}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="firstName" label="First name" tag="Required" error={errors.firstName}>
            {(p) => (
              <input
                {...p}
                data-field="firstName"
                type="text"
                value={form.firstName}
                onChange={(e) => set({ firstName: e.target.value })}
                autoComplete="given-name"
                autoCapitalize="words"
                enterKeyHint="next"
                maxLength={60}
              />
            )}
          </Field>
          <Field id="phone" label="Phone number" tag="Required" error={errors.phone}>
            {(p) => (
              <input
                {...p}
                data-field="phone"
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set({ phone: e.target.value })}
                autoComplete="tel"
                enterKeyHint="next"
                maxLength={20}
              />
            )}
          </Field>
        </div>
        <fieldset
          data-field="contactPreference"
          aria-describedby={errors.contactPreference ? "pref-err" : undefined}
        >
          <legend className="text-[1.0625rem] font-semibold text-ink">
            How would you like Bob to contact you?
            <Tag kind="Required" />
          </legend>
          <FieldError id="pref-err" msg={errors.contactPreference} />
          <div className="mt-2 grid grid-cols-3 gap-2">
            {CONTACT_PREFERENCES.map((c) => (
              <Tile
                key={c}
                type="radio"
                name="contactPreference"
                value={c}
                checked={form.contactPreference === c}
                onChange={() => set({ contactPreference: c })}
                className="items-center"
              >
                {CONTACT_LABELS[c]}
              </Tile>
            ))}
          </div>
        </fieldset>
        <Field
          id="email"
          label="Email"
          tag={form.contactPreference === "email" ? "Required" : "Optional"}
          error={errors.email}
        >
          {(p) => (
            <input
              {...p}
              data-field="email"
              type="email"
              inputMode="email"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="done"
              maxLength={254}
              className={`${p.className} sm:max-w-md`}
            />
          )}
        </Field>
      </section>

      <section aria-label="More details" className="rounded-md border border-line-light bg-white">
        <button
          type="button"
          aria-expanded={notesOpen || !!errors.notes}
          aria-controls="notes-panel"
          onClick={() => setNotesOpen((o) => !o)}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left"
        >
          <span className="font-semibold text-ink">
            Anything else Bob should know?
            <Tag kind="Optional" />
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-teal-deep">
            {notesOpen ? "Hide" : "Add details"}
            <ChevronDown
              className={`size-5 transition-transform duration-(--motion-fast) ${notesOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </span>
        </button>
        {(notesOpen || !!errors.notes) && (
          <div id="notes-panel" className="border-t border-line-light p-4">
            <label htmlFor="notes" className="sr-only">
              Anything else Bob should know?
            </label>
            <textarea
              id="notes"
              data-field="notes"
              aria-invalid={!!errors.notes}
              aria-describedby={errors.notes ? "notes-err" : undefined}
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              rows={4}
              maxLength={1500}
              className={`${INPUT} mt-0 py-3 ${errors.notes ? INPUT_ERR : ""}`}
            />
            <FieldError id="notes-err" msg={errors.notes} />
          </div>
        )}
      </section>
    </div>
  );
}
