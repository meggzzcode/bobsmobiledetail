import { useRef, useState } from "react";
import { Check } from "lucide-react";
import {
  addDaysLocal,
  describeSchedulingError,
  formatLocalDateLong,
  formatTimeRange,
  todayLocal,
  useCompleteAppointment,
} from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { btn } from "@/components/site/btn";
import { areaField, field, labelCls } from "./Sheet";
import { money } from "@/features/manager/quote-display";
import { useInquiryActions } from "@/features/manager/source";
import { dollarsToCents } from "./time";

/** Short "job done" sheet. Amount left empty means unknown: never $0, never the listed price. */
/**
 * After a job: pick when to ask this customer about the next wash. It only sets the follow-up date Bob already
 * has (shown on Home when due). Nothing is sent to the customer, and there is no reward, balance or account.
 */
function RebookReminder({ inquiryId, name }: { inquiryId: string; name: string }) {
  const actions = useInquiryActions();
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "set"; date: string } | { kind: "skip" } | { kind: "error" }
  >({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const pick = async (weeks: number) => {
    if (busy) return;
    setBusy(true);
    const date = addDaysLocal(todayLocal(), weeks * 7);
    try {
      await actions.update(inquiryId, { followUpDate: date });
      setState({ kind: "set", date });
    } catch {
      setState({ kind: "error" });
    } finally {
      setBusy(false);
    }
  };
  if (state.kind === "skip") return null;
  if (state.kind === "set")
    return (
      <p role="status" className="text-sm font-semibold text-teal-deep" data-testid="rebook-set">
        Reminder set for {formatLocalDateLong(state.date)}. It shows on Home when it's due. Nothing
        is sent to {name}.
      </p>
    );
  return (
    <section
      aria-label="Next wash reminder"
      className="space-y-2 rounded-md border border-line-light bg-white p-3"
      data-testid="rebook"
    >
      <p className="font-semibold text-ink">Remind me to ask {name} about the next wash?</p>
      {state.kind === "error" && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          The reminder was not saved. Try again, or set it later on their record.
        </p>
      )}
      <div className="grid grid-cols-3 gap-2">
        {[4, 8, 12].map((w) => (
          <button
            key={w}
            type="button"
            disabled={busy}
            onClick={() => void pick(w)}
            className={btn({ variant: "outlineLight", size: "sm" })}
          >
            {w} weeks
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setState({ kind: "skip" })}
        className="min-h-11 text-sm font-semibold text-slate underline underline-offset-4"
      >
        No reminder
      </button>
    </section>
  );
}

export function CompleteForm({
  appt,
  onClose,
  onSaved,
}: {
  appt: Appointment;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const complete = useCompleteAppointment();
  const busy = useRef(false);
  const [service, setService] = useState(appt.service);
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  /** What was saved, echoed back: the amount in dollars, or null when none was recorded. */
  const [recorded, setRecorded] = useState<number | null>(null);
  // An appointment that has not started yet can still be completed early (the work may really be done),
  // but only after an explicit confirmation.
  const early = Date.parse(appt.startAt) > Date.now();
  const [confirmed, setConfirmed] = useState(false);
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
        <p className="font-semibold text-ink" data-testid="complete-recorded">
          {recorded !== null ? `Recorded ${money(recorded)}.` : "No amount recorded."}
        </p>
        {appt.inquiryId && (
          <RebookReminder inquiryId={appt.inquiryId} name={appt.customerName || "the customer"} />
        )}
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
    if (early && !confirmed) return setError("Tick the box to confirm the work is done.");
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
      setRecorded(cents);
      setDone(true);
      onSaved?.();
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
      {early && (
        <div
          data-testid="complete-early"
          className="space-y-2 rounded-md border-l-4 border-pink-deep bg-white p-3.5"
        >
          <p className="text-sm font-semibold text-ink">This appointment hasn't started yet.</p>
          <label
            htmlFor="cj-confirm"
            className="flex min-h-11 cursor-pointer items-start gap-3 text-sm text-ink"
          >
            <input
              id="cj-confirm"
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-[var(--color-teal-deep)]"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            The work for {appt.customerName || "this customer"} is already done.
          </label>
        </div>
      )}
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
