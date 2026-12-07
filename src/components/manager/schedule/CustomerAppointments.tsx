import { addDaysLocal, todayLocal, useSchedule } from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { AppointmentCard } from "./cards";

/** A customer's confirmed upcoming private appointments (next six months). Completed work is in their history. */
export function CustomerAppointments({
  inquiryId,
  onView,
  onComplete,
}: {
  inquiryId: string;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
}) {
  const today = todayLocal();
  const q = useSchedule(today, addDaysLocal(today, 180));
  const mine = (q.data?.appointments ?? []).filter(
    (a) => a.kind === "private" && a.inquiryId === inquiryId && a.status === "confirmed",
  );
  if (!mine.length) return null;
  return (
    <section aria-labelledby="upcoming-h" className="space-y-3" data-testid="customer-appointments">
      <h2 id="upcoming-h" className="font-display text-[1.5rem] font-bold text-ink">
        Upcoming appointments
      </h2>
      <ul className="space-y-3">
        {mine.map((a) => (
          <li key={a.id}>
            <AppointmentCard appt={a} onView={onView} onComplete={onComplete} />
          </li>
        ))}
      </ul>
    </section>
  );
}
