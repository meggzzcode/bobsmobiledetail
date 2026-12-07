import { useRef, useState } from "react";
import { Check } from "lucide-react";
import {
  describeSchedulingError,
  formatLocalDateLong,
  formatTimeRange,
  todayLocal,
  useCompleteAppointment,
} from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { btn } from "@/components/site/btn";
import { areaField, field, labelCls } from "./Sheet";
import { dollarsToCents } from "./time";

/** Short "job done" sheet. Amount left empty means unknown: never $0, never the listed price. */
export function CompleteForm({ appt, onClose }: { appt: Appointment; onClose: () => void }) {
  const complete = useCompleteAppointment();
  const busy = useRef(false);
  const [service, setService] = useState(appt.service);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const today = todayLocal();

  if (done)
    return (
      <div className="space-y-4" data-testid="complete-done">
        <p
          role="status"
          className="flex items-center gap-2 font-display text-2xl font-bold text-ink"
        >
          <Check className="size-6 text-teal-deep" aria-hidden="true" /> Job saved.
        </p>
        <p className="text-slate">
          It's now in {appt.customerName || "the customer"}'s history and off your upcoming list.
        </p>
        <button
          type="button"
          onClick={onClose}
          className={btn({ variant: "primary", size: "lg", className: "w-full" })}
        >
          Done
        </button>
      </div>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || complete.isPending) return;
    const cents = dollarsToCents(amount);
    if (cents === "bad") return setError("Enter the amount as dollars, like 125 or 125.50.");
    setError("");
    busy.current = true;
    try {
      await complete.mutateAsync({
        id: appt.id,
        input: {
          ...(service.trim() && service.trim() !== appt.service ? { service: service.trim() } : {}),
          ...(cents !== null ? { amountCents: cents } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
      setDone(true);
    } catch (err) {
      setError(describeSchedulingError(err));
    } finally {
      busy.current = false;
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <dl className="space-y-0.5 rounded-md border border-line-light bg-white p-3.5">
        <dt className="sr-only">Customer</dt>
        <dd className="font-display text-[1.35rem] leading-tight font-bold text-ink">
          {appt.customerName}
        </dd>
        {appt.vehicle && (
          <>
            <dt className="sr-only">Vehicle</dt>
            <dd className="text-sm text-slate">{appt.vehicle}</dd>
          </>
        )}
        <dt className="sr-only">When</dt>
        <dd className="text-sm text-slate">
          {appt.localDate === today ? "Today" : formatLocalDateLong(appt.localDate)},{" "}
          {formatTimeRange(appt.startAt, appt.endAt)}
        </dd>
      </dl>
      <div className="space-y-1">
        <label htmlFor="cj-service" className={labelCls}>
          Service done
        </label>
        <input
          id="cj-service"
          className={field}
          autoComplete="off"
          maxLength={120}
          value={service}
          onChange={(e) => setService(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label htmlFor="cj-amount" className={labelCls}>
          Amount charged, in dollars <span className="font-normal text-muted-ink">(optional)</span>
        </label>
        <input
          id="cj-amount"
          className={field}
          inputMode="decimal"
          autoComplete="off"
          maxLength={10}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <p className="text-xs text-muted-ink">Leave it empty if you don't know yet.</p>
      </div>
      <div className="space-y-1">
        <label htmlFor="cj-notes" className={labelCls}>
          Private notes <span className="font-normal text-muted-ink">(optional)</span>
        </label>
        <textarea
          id="cj-notes"
          rows={3}
          maxLength={1000}
          className={areaField}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={complete.isPending}
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        <Check className="size-5" aria-hidden="true" />
        {complete.isPending ? "Saving…" : "Save job"}
      </button>
    </form>
  );
}
