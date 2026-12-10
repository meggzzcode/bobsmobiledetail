import {
  addDaysLocal,
  formatTimeRange,
  todayLocal,
  useCanceledNotes,
  useScheduleSpan,
} from "@/features/scheduling";
import { appointmentDateText } from "@/features/manager/appointment-when";
import { money } from "@/features/manager/quote-display";
import type { Appointment } from "@/shared/scheduling-types";
import { AppointmentCard } from "./cards";

/**
 * A customer's confirmed private appointments that are still open, soonest first: the next six months AND any
 * earlier one that was never finished (it still blocks Completed / Closed / delete, so it must be visible).
 */
export function useCustomerUpcoming(inquiryId: string | undefined): Appointment[] {
  return useCustomerSchedule(inquiryId).upcoming;
}

/**
 * What the schedule says about one customer. `upcoming` = confirmed private appointments (card + actions);
 * `any` = a confirmed appointment of ANY kind (private or a resident booking), which is what makes
 * "Appointment agreed" true. `ready` is false until the schedule has loaded.
 */
export function useCustomerSchedule(inquiryId: string | undefined): {
  upcoming: Appointment[];
  any: boolean;
  ready: boolean;
  /** Completed and canceled private appointments, most recent first. */
  finished: Appointment[];
} {
  const today = todayLocal();
  const q = useScheduleSpan(addDaysLocal(today, -180), addDaysLocal(today, 180), !!inquiryId);
  const mine = (q.data?.appointments ?? []).filter(
    (a) =>
      !!inquiryId && a.inquiryId === inquiryId && a.status === "confirmed" && a.kind !== "block",
  );
  const finished = (q.data?.appointments ?? [])
    .filter(
      (a) =>
        !!inquiryId &&
        a.inquiryId === inquiryId &&
        a.kind === "private" &&
        (a.status === "completed" || a.status === "canceled"),
    )
    .sort((a, b) => (a.startAt < b.startAt ? 1 : -1));
  return {
    finished,
    upcoming: mine
      .filter((a) => a.kind === "private")
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1)),
    any: mine.length > 0,
    ready: !!q.data,
  };
}

/** One quiet line for finished work: "Thu, Dec 10 · 1:30 PM – 3:30 PM · done $150.00", or "Canceled Fri, Dec 11". */
export function finishedLine(a: Appointment, today: string): string {
  const day = appointmentDateText(a.localDate, today);
  if (a.status === "canceled") return `Canceled ${day}`;
  const amount = a.amountCents !== null ? ` ${money(a.amountCents)}` : "";
  return `${day} · ${formatTimeRange(a.startAt, a.endAt)} · done${amount}`;
}

/** A customer's open private appointments, then a line for each recently finished or canceled one. */
export function CustomerAppointments({
  inquiryId,
  onView,
  onComplete,
}: {
  inquiryId: string;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
}) {
  const { upcoming: mine, finished: done } = useCustomerSchedule(inquiryId);
  // Canceled ones are not on the schedule any more; a note for this visit keeps the trace.
  const canceled = useCanceledNotes(inquiryId);
  const finished = [
    ...done,
    ...canceled.map((n) => ({ ...n, status: "canceled", amountCents: null }) as Appointment),
  ].sort((a, b) => (a.startAt < b.startAt ? 1 : -1));
  if (!mine.length && !finished.length) return null;
  const today = todayLocal();
  return (
    <section aria-labelledby="upcoming-h" className="space-y-3" data-testid="customer-appointments">
      <h2 id="upcoming-h" className="font-display text-[1.25rem] font-bold text-ink">
        Appointments
      </h2>
      {mine.length > 0 && (
        <ul className="space-y-3">
          {mine.map((a) => (
            <li key={a.id}>
              <AppointmentCard appt={a} onView={onView} onComplete={onComplete} showDate />
            </li>
          ))}
        </ul>
      )}
      {finished.length > 0 && (
        <ul className="space-y-1 text-sm text-slate" data-testid="customer-appointment-history">
          {finished.slice(0, 3).map((a) => (
            <li key={a.id} data-status={a.status}>
              {finishedLine(a, today)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
