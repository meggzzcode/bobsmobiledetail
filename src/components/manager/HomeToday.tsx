import type { Appointment } from "@/shared/scheduling-types";
import { addDaysLocal, formatTime, todayLocal } from "@/features/scheduling";
import { splitToday } from "@/features/manager/home";
import { AppointmentCard, VisitCard } from "./schedule/cards";
import type { AgendaItem } from "./schedule/agenda";

/**
 * The next job on Home, with contact and directions one tap away. Jobs that are over but never marked Complete
 * come first, one line each, because they are the ones that can be forgotten. Everything else is on the schedule
 * (the "Today" count opens it). `nextAfterToday` is shown, with its date, only when nothing is left today.
 */
export function HomeToday({
  agenda,
  nowMs,
  onView,
  onComplete,
  nextAfterToday,
}: {
  agenda: AgendaItem[];
  nowMs: number;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
  nextAfterToday?: Appointment | null;
}) {
  const { next, earlier } = splitToday(agenda, nowMs);
  const awaiting = earlier.flatMap((it) =>
    it.kind === "private" && Date.parse(it.appt.endAt) <= nowMs && it.appt.status === "confirmed"
      ? [it]
      : [],
  );
  const dayAfter = nextAfterToday ? nextAfterToday.localDate : "";

  return (
    <div className="space-y-3" data-testid="home-today-list">
      {awaiting.length > 0 && (
        <section aria-label="Still to complete" className="space-y-1.5" data-testid="home-awaiting">
          <h2 className="eyebrow text-muted-ink">Still to complete · {awaiting.length}</h2>
          <ul className="space-y-1.5">
            {awaiting.map(({ key, appt }) => {
              const name = appt.customerName || "Customer";
              return (
                <li key={key} data-kind="private" className="flex items-stretch gap-2">
                  <button
                    type="button"
                    onClick={() => onView(appt)}
                    data-testid="appointment-open"
                    data-appt-id={appt.id}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md border border-line-light bg-white px-3 text-left"
                  >
                    <span className="min-w-0 flex-1 truncate font-semibold text-ink">{name}</span>
                    <span className="shrink-0 text-sm text-muted-ink max-[359px]:hidden">
                      {formatTime(appt.startAt)}
                    </span>
                    <span className="sr-only">. View appointment</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onComplete(appt)}
                    aria-label={`Complete job: ${name}`}
                    className="card-press inline-flex min-h-11 shrink-0 items-center justify-center rounded-2xl bg-teal-deep px-3 text-sm font-semibold text-white"
                  >
                    Complete
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {!next && (
        <p data-testid={agenda.length ? "today-over" : "today-empty"} className="text-slate">
          {!agenda.length
            ? "Nothing booked today."
            : awaiting.length > 0
              ? "Nothing else is scheduled today."
              : "Nothing left today."}
        </p>
      )}
      {next && next.kind !== "block" && (
        <div className="next-settle space-y-1.5" data-testid="home-next">
          <h2 className="eyebrow text-muted-ink">Next</h2>
          {next.kind === "visit" ? (
            <VisitCard visit={next.visit} />
          ) : (
            <AppointmentCard appt={next.appt} onView={onView} onComplete={onComplete} dense />
          )}
        </div>
      )}
      {!next && nextAfterToday && (
        <section aria-label="Tomorrow" className="space-y-1.5" data-testid="home-tomorrow">
          <h2 className="eyebrow text-muted-ink">
            {dayAfter === addDaysLocal(todayLocal(new Date(nowMs)), 1) ? "Tomorrow" : "Coming up"}
          </h2>
          <AppointmentCard
            appt={nextAfterToday}
            onView={onView}
            onComplete={onComplete}
            showDate
            dense
          />
        </section>
      )}
    </div>
  );
}
