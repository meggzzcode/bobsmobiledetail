import { Link } from "@tanstack/react-router";
import {
  Ban,
  Check,
  ChevronRight,
  CircleDashed,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Users,
} from "lucide-react";
import {
  directionsUrl,
  formatMoney,
  formatTimeRange,
  ownerAppointmentLabel,
  ownerVisitLabel,
  todayLocal,
} from "@/features/scheduling";
import { appointmentDateText } from "@/features/manager/appointment-when";
import { usePartnerOptions } from "@/features/manager/source";
import { ContactAction } from "@/components/site/contact";
import type { Appointment, VisitWithAppointments } from "@/shared/scheduling-types";
import { btn } from "@/components/site/btn";
import { visitCounts } from "./agenda";
import { visitLink } from "@/features/manager/links";

const quiet =
  "inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-md border border-input bg-white px-2 text-sm font-semibold text-ink transition-colors duration-(--motion-fast) hover:border-ink";

/** Status is always words plus an icon, never colour alone. */
export function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: "confirmed" | "proposed" | "done" | "muted";
}) {
  const cls = {
    confirmed: "border-teal-deep bg-teal-deep text-white",
    proposed: "border-dashed border-pink-deep bg-white text-pink-deep",
    done: "border-teal-deep/40 bg-teal-deep/10 text-teal-deep",
    muted: "border-dashed border-input bg-transparent text-muted-ink",
  }[tone];
  const Icon = tone === "proposed" ? CircleDashed : tone === "muted" ? Ban : Check;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {label}
    </span>
  );
}

/** Has the appointment started (or passed)? Only then does the card offer "Complete job" up front. */
export const hasStarted = (a: Appointment, now = Date.now()) => Date.parse(a.startAt) <= now;

/**
 * The ONE card for a private appointment (Home, Schedule and a customer's record all use it).
 * The card body is a single button that opens the detail (no nested controls); Call / Text / Directions are
 * siblings under it. The only job action on the card is "Complete job", and only once the appointment has
 * started: an upcoming appointment is opened with "View appointment" (completion is deliberate, in the detail).
 */
export function AppointmentCard({
  appt,
  onView,
  onComplete,
  showDate = false,
  dense = false,
}: {
  appt: Appointment;
  onView: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
  /**
   * Put the weekday and date before the time ("Sat, Dec 12 · 8:00 AM – 10:00 AM", with the year when it is not
   * obvious). Off inside a single-day group (Home, Schedule); on wherever the card stands alone, such as a
   * customer's record.
   */
  showDate?: boolean;
  /** Home's "next" card: leaves out the agreed price and the "View appointment" footer (the card itself opens it). */
  dense?: boolean;
}) {
  const done = appt.status === "completed";
  const what = [appt.vehicle, appt.service].filter(Boolean).join(" · ");
  const name = appt.customerName || "Customer";
  const time = formatTimeRange(appt.startAt, appt.endAt);
  const when = showDate ? `${appointmentDateText(appt.localDate, todayLocal())} · ${time}` : time;
  return (
    <article
      aria-label={`${name}, ${when}`}
      className="relative overflow-hidden rounded-lg border border-line-light bg-white pl-2"
    >
      <span aria-hidden="true" className="absolute inset-y-4 left-2 w-1 rounded-full bg-teal" />
      <button
        type="button"
        onClick={() => onView(appt)}
        data-testid="appointment-open"
        data-appt-id={appt.id}
        className="block w-full space-y-1 px-3.5 pt-3 pb-2.5 text-left hover:bg-stone/60"
      >
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-ink">{when}</span>
          <StatusPill
            label={ownerAppointmentLabel(appt.status)}
            tone={done ? "done" : "confirmed"}
          />
        </span>
        <span className="block truncate font-display text-[1.3rem] leading-tight font-bold text-ink">
          {name}
        </span>
        {what && <span className="block text-sm text-slate">{what}</span>}
        {appt.address && (
          <span className="flex items-start gap-1.5 text-sm text-slate">
            <MapPin className="mt-0.5 size-4 shrink-0 text-teal-deep" aria-hidden="true" />
            <span className="min-w-0 break-words">{appt.address}</span>
          </span>
        )}
        {!dense && appt.priceCents !== null && (
          <span className="block text-sm text-muted-ink">
            Agreed price {formatMoney(appt.priceCents)}
          </span>
        )}
        {/* No aria-label: the name is the visible text (time or date first), so "tap 9:00 AM" works by voice. */}
        {!dense ? (
          <span className="flex items-center justify-between pt-1 text-sm font-semibold text-teal-deep">
            View appointment
            <ChevronRight className="size-5" aria-hidden="true" />
          </span>
        ) : (
          <span className="sr-only">. View appointment</span>
        )}
      </button>
      {(appt.phone || appt.address) && (
        <div className="flex gap-1.5 px-3.5 pb-3">
          {appt.phone && (
            <>
              <ContactAction
                kind="call"
                target={{ name: appt.customerName, value: appt.phone }}
                className={quiet}
                ariaLabel={`Call ${name}`}
              >
                <Phone className="size-4 text-teal-deep" aria-hidden="true" /> Call
              </ContactAction>
              <ContactAction
                kind="text"
                target={{ name: appt.customerName, value: appt.phone }}
                className={quiet}
                ariaLabel={`Text ${name}`}
              >
                <MessageSquare className="size-4 text-teal-deep" aria-hidden="true" /> Text
              </ContactAction>
            </>
          )}
          {appt.address && (
            <a
              href={directionsUrl(appt.address)}
              target="_blank"
              rel="noopener noreferrer"
              className={quiet}
              aria-label={`Directions to ${name}`}
            >
              <Navigation className="size-4 text-teal-deep" aria-hidden="true" /> Directions
            </a>
          )}
        </div>
      )}
      {appt.status === "confirmed" && hasStarted(appt) && (
        <div className="px-3.5 pb-3">
          <button
            type="button"
            onClick={() => onComplete(appt)}
            className={btn({ variant: "primary", size: "sm", className: "w-full" })}
          >
            <Check className="size-4" aria-hidden="true" /> Complete job
          </button>
        </div>
      )}
    </article>
  );
}

/** Blocked time (supplies run, lunch). Plain, not tappable. */
export function BlockRow({
  appt,
  onRemove,
}: {
  appt: Appointment;
  onRemove?: ((a: Appointment) => void) | undefined;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-dashed border-input bg-white px-3.5 py-3 text-sm text-slate">
      <Ban className="size-4 shrink-0 text-muted-ink" aria-hidden="true" />
      <span className="font-semibold text-ink">{formatTimeRange(appt.startAt, appt.endAt)}</span>
      <span className="min-w-0 flex-1 truncate">Blocked{appt.notes ? `: ${appt.notes}` : ""}</span>
      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(appt)}
          aria-label={`Remove time off, ${formatTimeRange(appt.startAt, appt.endAt)}`}
          className="min-h-11 shrink-0 font-semibold text-ink underline underline-offset-4"
        >
          Remove
        </button>
      )}
    </div>
  );
}

/**
 * A community visit is ONE card, however many neighbours booked. Proposed is dashed and magenta so it
 * never looks like a firm commitment.
 */
export function VisitCard({ visit }: { visit: VisitWithAppointments }) {
  const partners = usePartnerOptions();
  const name = partners.find((p) => p.id === visit.partnerId)?.label || "Community visit";
  const { confirmed, requested } = visitCounts(visit);
  const proposed = visit.status === "proposed";
  const tone = proposed
    ? "proposed"
    : visit.status === "confirmed"
      ? "confirmed"
      : visit.status === "completed"
        ? "done"
        : "muted";
  return (
    <article
      aria-label={`Community visit, ${name}, ${formatTimeRange(visit.startAt, visit.endAt)}`}
      className={`relative space-y-2 rounded-3xl border bg-white p-3.5 pl-5 ${proposed ? "border-dashed border-pink-deep/60" : "border-line-light"}`}
    >
      <span aria-hidden="true" className="absolute inset-y-4 left-2 w-1 rounded-full bg-pink" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-ink">{formatTimeRange(visit.startAt, visit.endAt)}</p>
        <StatusPill label={ownerVisitLabel(visit.status)} tone={tone} />
      </div>
      <div className="min-w-0">
        <p className="eyebrow text-pink-deep">Community visit</p>
        <h3 className="truncate font-display text-[1.35rem] leading-tight font-bold text-ink">
          {name}
        </h3>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate">
          <Users className="size-4 shrink-0 text-pink-deep" aria-hidden="true" />
          {confirmed} confirmed
          {requested > 0 && ` · ${requested} waiting for your decision`}
        </p>
      </div>
      <Link {...visitLink(visit.id)} className={`${quiet} w-full sm:w-auto`}>
        Open visit
      </Link>
    </article>
  );
}
