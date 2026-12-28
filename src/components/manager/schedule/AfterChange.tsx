import { useEffect, useState } from "react";
import { CalendarPlus, MessageSquare, Phone } from "lucide-react";
import { calendarIcs, formatLocalDateLong, formatTimeRange } from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";
import { MemberConfirmText } from "@/components/manager/MemberCard";

const quiet =
  "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-ink px-4 font-semibold text-white hover:bg-surface";

/**
 * Optional calendar file. A real link to a blob (works in iPhone Safari); if the browser cannot make
 * one, nothing is shown and nothing else is affected.
 */
export function AddToCalendar({ appt }: { appt: Appointment }) {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    try {
      if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return;
      const blob = new Blob([calendarIcs({ kind: "owner", appointment: appt })], {
        type: "text/calendar;charset=utf-8",
      });
      url = URL.createObjectURL(blob);
      setHref(url);
    } catch {
      setHref(null);
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [appt]);
  if (!href) return null;
  return (
    <div className="space-y-1">
      <a
        href={href}
        download="appointment.ics"
        className={btn({ variant: "outlineLight", size: "sm", className: "w-full" })}
      >
        <CalendarPlus className="size-4" aria-hidden="true" /> Add to my calendar
      </a>
      <p className="text-sm text-muted-ink">
        This doesn't sync: if you change the appointment, add it again.
      </p>
    </div>
  );
}

/**
 * Shown after an appointment is saved, changed or canceled. The customer is never messaged for you:
 * Call and Text are right here when you want to tell them.
 */
export function AfterChange({
  appt,
  headline,
  onDone,
  calendar,
  onUndo,
  undoing,
  announceOnly,
}: {
  appt: Appointment;
  headline: string;
  onDone: () => void;
  calendar?: boolean;
  onUndo?: () => void;
  undoing?: boolean;
  /** The sheet heading already says it: keep the message for screen readers only. */
  announceOnly?: boolean;
}) {
  const name = appt.customerName || "the customer";
  return (
    <div className="space-y-4" data-testid="after-change">
      <p
        role="status"
        className={
          announceOnly
            ? "sr-only"
            : "flex items-center gap-2 font-display text-2xl font-bold text-ink"
        }
      >
        <svg
          viewBox="0 0 24 24"
          className="draw-check size-6 text-teal-deep"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>{" "}
        {headline}
      </p>
      <p className="text-ink">
        {appt.customerName}
        <br />
        <span className="text-slate">
          {formatLocalDateLong(appt.localDate)}, {formatTimeRange(appt.startAt, appt.endAt)}
        </span>
      </p>
      <p className="text-sm text-slate">
        Nothing was sent. Call or text {name} if you want to let them know.
      </p>
      {appt.phone && appt.status === "confirmed" && (
        <MemberConfirmText
          inquiryId={appt.inquiryId ?? ""}
          priceCents={appt.priceCents}
          name={appt.customerName}
          phone={appt.phone}
          date={appt.localDate}
          time={formatTimeRange(appt.startAt, appt.endAt)}
        />
      )}
      {appt.phone && (
        <div className="flex gap-2">
          <ContactAction
            kind="call"
            target={{ name: appt.customerName, value: appt.phone }}
            className={quiet}
          >
            <Phone className="size-5 text-teal" aria-hidden="true" /> Call
          </ContactAction>
          <ContactAction
            kind="text"
            target={{ name: appt.customerName, value: appt.phone }}
            className={quiet}
          >
            <MessageSquare className="size-5 text-teal" aria-hidden="true" /> Text
          </ContactAction>
        </div>
      )}
      {calendar && <AddToCalendar appt={appt} />}
      {onUndo && (
        <button
          type="button"
          onClick={onUndo}
          disabled={undoing}
          className={btn({ variant: "outlineLight", size: "sm", className: "w-full" })}
        >
          {undoing ? "Restoring…" : "Undo: put it back"}
        </button>
      )}
      <button
        type="button"
        onClick={onDone}
        className={btn({ variant: "primary", size: "lg", className: "w-full" })}
      >
        Done
      </button>
    </div>
  );
}
