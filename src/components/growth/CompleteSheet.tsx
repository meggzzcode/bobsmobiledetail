import { useState } from "react";
import { btn } from "@/components/site/btn";
import { describeSchedulingError, useCompleteAppointment } from "@/features/scheduling";
import { priceToCents } from "@/features/toolkit/visit-plan";
import type { Appointment } from "@/shared/scheduling-types";
import { Field, Notice, area, field } from "./kit";

/**
 * Small "Complete job" sheet. Replaceable: it only needs an appointment and an `onDone` callback.
 * The amount is optional; leaving it empty keeps the amount unknown (never $0, never the listed price).
 */
export function CompleteSheet({
  appointment,
  onDone,
  onCancel,
}: {
  appointment: Appointment;
  onDone: () => void;
  onCancel: () => void;
}) {
  const complete = useCompleteAppointment();
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const t = amount.trim();
    const cents = t === "" ? null : priceToCents(t);
    if (t !== "" && cents === null) {
      setError("Enter the amount you were paid, for example 65, or leave it empty.");
      return;
    }
    try {
      await complete.mutateAsync({
        id: appointment.id,
        input: { amountCents: cents, ...(notes.trim() ? { notes: notes.trim() } : {}) },
      });
      onDone();
    } catch (err) {
      setError(describeSchedulingError(err));
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="space-y-3 rounded-lg border-2 border-ink/20 bg-secondary p-3"
      aria-label={`Complete job for ${appointment.customerName}`}
    >
      <Field
        id={`amt-${appointment.id}`}
        label="Amount you were paid ($, optional)"
        hint="Only what you actually received. Leave empty if you do not know yet."
      >
        <input
          id={`amt-${appointment.id}`}
          inputMode="decimal"
          className={field}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
        />
      </Field>
      <Field id={`jn-${appointment.id}`} label="Notes (optional)">
        <textarea
          id={`jn-${appointment.id}`}
          rows={2}
          maxLength={500}
          className={area}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      {error && <Notice tone="warn">{error}</Notice>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={complete.isPending}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Save completed job
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          Not now
        </button>
      </div>
    </form>
  );
}
