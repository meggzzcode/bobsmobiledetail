import { addDaysLocal, todayLocal, useScheduleSpan } from "@/features/scheduling";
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
} {
  const today = todayLocal();
  const q = useScheduleSpan(addDaysLocal(today, -180), addDaysLocal(today, 180), !!inquiryId);
  const mine = (q.data?.appointments ?? []).filter(
    (a) =>
      !!inquiryId && a.inquiryId === inquiryId && a.status === "confirmed" && a.kind !== "block",
  );
  return {
    upcoming: mine
      .filter((a) => a.kind === "private")
      .sort((a, b) => (a.startAt < b.startAt ? -1 : 1)),
    any: mine.length > 0,
    ready: !!q.data,
  };
}

/** A customer's open private appointments. Completed work is in their history. */
export function CustomerAppointments({
  inquiryId,
  onView,
  onComplete,
}: {
  inquiryId: string;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
}) {
  const mine = useCustomerUpcoming(inquiryId);
  if (!mine.length) return null;
  return (
    <section aria-labelledby="upcoming-h" className="space-y-3" data-testid="customer-appointments">
      <h2 id="upcoming-h" className="font-display text-[1.25rem] font-bold text-ink">
        Appointments
      </h2>
      <ul className="space-y-3">
        {mine.map((a) => (
          <li key={a.id}>
            <AppointmentCard appt={a} onView={onView} onComplete={onComplete} showDate />
          </li>
        ))}
      </ul>
    </section>
  );
}
