import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { quoteContent } from "@/content";
import { CONTACT_LABELS, timeText, type QuoteForm } from "@/features/quote/flow";
import { latestPreferredDate, CONTACT_PREFERENCES } from "@/shared/inquiry";
import { formatPreferredDate, todayInGeorgia } from "@/features/quote/message";
import { Chip, Field, FieldError, INPUT, INPUT_ERR, Tag } from "./ui";
import type { StepProps } from "./StepVehicle";

interface Props extends StepProps {
  /** Concise travel text for the entered ZIP (from the configured policy). */
  travelText: string;
}

/** A compact optional section: one row that shows the current answer and opens its fields on demand. */
function Disclosure({
  id,
  field,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  field: string;
  title: ReactNode;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-md border border-line-light bg-white">
      <button
        type="button"
        data-field={field}
        aria-expanded={open}
        aria-controls={id}
        onClick={onToggle}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-3.5 text-left"
      >
        <span className="min-w-0">
          <span className="block font-semibold text-ink">{title}</span>
          <span className="block truncate text-sm text-slate">{summary}</span>
        </span>
        <ChevronDown
          className={`size-5 shrink-0 text-teal-deep ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id={id} className="border-t border-line-light p-3.5">
          {children}
        </div>
      )}
    </section>
  );
}

/** Step 3 fields: where, when, who. The compact request summary and the send button follow in the page. */
export function StepDetails({ form, set, errors, travelText }: Props) {
  // A refused note, date, time or email must be visible: the panel opens whenever one is flagged.
  const [notesOpen, setNotesOpen] = useState(form.notes.trim() !== "" || !!errors.notes);
  const [whenOpen, setWhenOpen] = useState(
    !!form.date || !!form.time || !!errors.date || !!errors.time,
  );
  const today = todayInGeorgia();
  const emailChosen = form.contactPreference === "email";
  const whenValue = [formatPreferredDate(form.date), timeText(form.time, quoteContent.timeWindows)]
    .filter(Boolean)
    .join(" · ");
  const whenSummary = whenValue || "Flexible. No preference needed.";
  return (
    <div className="space-y-6">
      <section aria-labelledby="where-h" className="space-y-2.5">
        <h3 id="where-h" className="font-display text-xl font-bold text-ink">
          Where is the vehicle?
        </h3>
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
          Bob comes to you, so he needs the address. It is only used for your request.{" "}
          <span data-testid="travel-note" className="text-slate">
            {travelText}
          </span>
        </p>
      </section>

      <Disclosure
        id="when-panel"
        field="date-toggle"
        title={
          <>
            When works for you?
            <Tag kind="Optional" />
          </>
        }
        summary={whenSummary}
        open={whenOpen || !!errors.date || !!errors.time}
        onToggle={() => setWhenOpen((o) => !o)}
      >
        <fieldset data-field="date-group" className="space-y-3">
          <legend className="sr-only">Preferred date and time</legend>
          <p className="text-sm text-muted-ink">
            A preference only, not a booking or live availability. Bob confirms the real time with
            you.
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
      </Disclosure>

      <section aria-labelledby="who-h" className="space-y-3">
        <h3 id="who-h" className="font-display text-xl font-bold text-ink">
          How can Bob reach you?
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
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
          <Field id="lastName" label="Last name" tag="Required" error={errors.lastName}>
            {(p) => (
              <input
                {...p}
                data-field="lastName"
                type="text"
                value={form.lastName}
                onChange={(e) => set({ lastName: e.target.value })}
                autoComplete="family-name"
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
              <Chip
                key={c}
                type="radio"
                name="contactPreference"
                value={c}
                checked={form.contactPreference === c}
                onChange={() => set({ contactPreference: c })}
              >
                {CONTACT_LABELS[c]}
              </Chip>
            ))}
          </div>
        </fieldset>
        {emailChosen && (
          <Field id="email" label="Email" tag="Required" error={errors.email}>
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
        )}
      </section>

      <Disclosure
        id="notes-panel"
        field="notes-toggle"
        title={
          <>
            Anything else Bob should know?
            <Tag kind="Optional" />
          </>
        }
        summary={form.notes.trim() ? form.notes.trim() : "Add a note"}
        open={notesOpen || !!errors.notes}
        onToggle={() => setNotesOpen((o) => !o)}
      >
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
          rows={3}
          maxLength={1500}
          className={`${INPUT} mt-0 py-3 ${errors.notes ? INPUT_ERR : ""}`}
        />
        <FieldError id="notes-err" msg={errors.notes} />
      </Disclosure>
    </div>
  );
}
