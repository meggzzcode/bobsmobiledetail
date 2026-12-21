import { Link } from "@tanstack/react-router";
import { ChevronRight, Users } from "lucide-react";
import type { Appointment, VisitWithAppointments } from "@/shared/scheduling-types";
import { addDaysLocal, formatTime, ownerAppointmentLabel, todayLocal } from "@/features/scheduling";
import { usePartnerOptions } from "@/features/manager/source";
import { visitLink } from "@/features/manager/links";
import { splitToday } from "@/features/manager/home";
import { AppointmentCard, BlockRow, StatusPill, VisitCard } from "./schedule/cards";
import { visitCounts, type AgendaItem } from "./schedule/agenda";

const LATER_SHOWN = 3;

const NextMark = () => (
  <span className="inline-flex items-center rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold tracking-wide text-white uppercase">
    Next
  </span>
);

const rowCls =
  "flex min-h-14 items-center gap-3 rounded-md border border-line-light bg-white px-3 py-2 text-left hover:border-ink/40";

/** One line per appointment: time, who, what. Secondary actions live in the appointment itself. */
function CompactAppointment({
  appt,
  past,
  onView,
  onComplete,
}: {
  appt: Appointment;
  past: boolean;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
}) {
  const name = appt.customerName || "Customer";
  const what = [appt.vehicle, appt.service].filter(Boolean).join(" · ");
  const done = appt.status === "completed";
  const needsCompleting = past && appt.status === "confirmed";
  return (
    <div className="flex items-stretch gap-2">
      <button
        type="button"
        onClick={() => onView(appt)}
        data-testid="appointment-open"
        data-appt-id={appt.id}
        className={`${rowCls} min-w-0 flex-1`}
      >
        <span className="w-[4.6rem] shrink-0 text-sm leading-tight font-semibold text-ink">
          {formatTime(appt.startAt)}
          <span className="block text-xs font-normal text-muted-ink">
            to {formatTime(appt.endAt)}
          </span>
        </span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-semibold text-ink">{name}</span>
          {what && <span className="block truncate text-sm text-slate">{what}</span>}
        </span>
        {done ? (
          <StatusPill label={ownerAppointmentLabel(appt.status)} tone="done" />
        ) : (
          <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
        )}
        <span className="sr-only">. View appointment</span>
      </button>
      {needsCompleting && (
        <button
          type="button"
          onClick={() => onComplete(appt)}
          aria-label={`Complete job: ${name}`}
          className="inline-flex min-h-14 shrink-0 items-center gap-1.5 rounded-md bg-teal-deep px-2.5 text-sm font-semibold text-white"
        >
          Complete
        </button>
      )}
    </div>
  );
}

function CompactVisit({ visit }: { visit: VisitWithAppointments }) {
  const partners = usePartnerOptions();
  const name = partners.find((p) => p.id === visit.partnerId)?.label || "Community visit";
  const { confirmed, requested } = visitCounts(visit);
  return (
    <Link {...visitLink(visit.id)} className={`${rowCls} border-l-4 border-l-pink`}>
      <span className="w-[4.6rem] shrink-0 text-sm leading-tight font-semibold text-ink">
        {formatTime(visit.startAt)}
        <span className="block text-xs font-normal text-muted-ink">
          to {formatTime(visit.endAt)}
        </span>
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate font-semibold text-ink">{name}</span>
        <span className="flex items-center gap-1 truncate text-sm text-slate">
          <Users className="size-3.5 shrink-0 text-pink-deep" aria-hidden="true" />
          Community visit · {confirmed} confirmed
          {requested > 0 && ` · ${requested} waiting`}
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-ink" aria-hidden="true" />
    </Link>
  );
}

function Item({
  it,
  past,
  onView,
  onComplete,
}: {
  it: AgendaItem;
  past: boolean;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
}) {
  if (it.kind === "block") return <BlockRow appt={it.appt} />;
  if (it.kind === "visit") return <CompactVisit visit={it.visit} />;
  return <CompactAppointment appt={it.appt} past={past} onView={onView} onComplete={onComplete} />;
}

/**
 * Today's work on Home: ONE next job in full (with a clear "Next" marker, and contact / directions one tap away),
 * everything else as one-line rows. Done and passed work drops to the bottom. `nextAfterToday` is the first
 * appointment on a later day, shown (with its date) only when nothing is left today.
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
  const { next, later, earlier } = splitToday(agenda, nowMs);
  const shownLater = later.slice(0, LATER_SHOWN);
  const hiddenLater = later.length - shownLater.length;
  const isPast = (it: AgendaItem) =>
    Date.parse(it.kind === "visit" ? it.visit.endAt : it.appt.endAt) <= nowMs;
  // Jobs that are over but were never marked Complete come FIRST: they are the ones that can be forgotten.
  const awaiting = earlier.filter(
    (it) => it.kind === "private" && isPast(it) && it.appt.status === "confirmed",
  );
  const done = earlier.filter((it) => !awaiting.includes(it));
  const dayAfter = nextAfterToday ? nextAfterToday.localDate : "";

  return (
    <div className="space-y-3" data-testid="home-today-list">
      {agenda.length === 0 && (
        <p data-testid="today-empty" className="text-slate">
          Nothing booked today. Use Add appointment below if a customer calls.
        </p>
      )}
      {awaiting.length > 0 && (
        <section aria-label="Still to complete" className="space-y-1.5" data-testid="home-awaiting">
          <h3 className="eyebrow text-muted-ink">Still to complete</h3>
          <ul className="space-y-1.5">
            {awaiting.map((it) => (
              <li key={it.key} data-kind={it.kind}>
                <Item it={it} past onView={onView} onComplete={onComplete} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!next && agenda.length > 0 && (
        <p data-testid="today-over" className="text-slate">
          {awaiting.length > 0 ? "Nothing else is scheduled today." : "Nothing left today."}
        </p>
      )}
      {next && (
        <div
          className="next-settle space-y-1.5 border-l-4 border-teal-deep pl-3"
          data-testid="home-next"
        >
          <NextMark />
          {next.kind === "visit" ? (
            <VisitCard visit={next.visit} />
          ) : next.kind === "private" ? (
            <AppointmentCard appt={next.appt} onView={onView} onComplete={onComplete} dense />
          ) : null}
        </div>
      )}
      {shownLater.length > 0 && (
        <section aria-label="Later today" className="space-y-1.5">
          <h3 className="eyebrow text-muted-ink">Later today</h3>
          <ul className="space-y-1.5">
            {shownLater.map((it) => (
              <li key={it.key} data-kind={it.kind}>
                <Item it={it} past={false} onView={onView} onComplete={onComplete} />
              </li>
            ))}
          </ul>
          {hiddenLater > 0 && (
            <Link
              to="/manager/schedule"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              {hiddenLater} more later today
            </Link>
          )}
        </section>
      )}
      {done.length > 0 && (
        <section aria-label="Earlier today" className="space-y-1.5">
          <h3 className="eyebrow text-muted-ink">Earlier today</h3>
          <ul className="space-y-1.5">
            {done.map((it) => (
              <li key={it.key} data-kind={it.kind}>
                <Item it={it} past={isPast(it)} onView={onView} onComplete={onComplete} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!next && nextAfterToday && (
        <section aria-label="Tomorrow" className="space-y-1.5" data-testid="home-tomorrow">
          <h3 className="eyebrow text-muted-ink">
            {dayAfter === addDaysLocal(todayLocal(new Date(nowMs)), 1) ? "Tomorrow" : "Coming up"}
          </h3>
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
