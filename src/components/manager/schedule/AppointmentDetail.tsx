import { useRef, useState } from "react";
import { Check, MapPin, MessageSquare, Navigation, PenLine, Phone } from "lucide-react";
import {
  describeSchedulingError,
  directionsUrl,
  formatLocalDateLong,
  formatMoney,
  formatTimeRange,
  ownerAppointmentLabel,
  clearCanceledNote,
  noteCanceled,
  useCancelAppointment,
  useCreatePrivate,
} from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { ContactAction } from "@/components/site/contact";
import { InquiryLink } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { AddToCalendar, AfterChange } from "./AfterChange";
import { StatusPill, hasStarted } from "./cards";
import { clockOf } from "./time";

const quiet =
  "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md bg-ink px-3 font-semibold text-white hover:bg-surface";

/** Everything about one private appointment, with the few changes Bob might make. */
export function AppointmentDetail({
  appt,
  onEdit,
  onComplete,
  onClose,
}: {
  appt: Appointment;
  onEdit: (a: Appointment) => void;
  onComplete: (a: Appointment) => void;
  onClose: () => void;
}) {
  const cancel = useCancelAppointment();
  const restore = useCreatePrivate();
  const busy = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [canceled, setCanceled] = useState(false);
  const [restored, setRestored] = useState<Appointment | null>(null);
  const [error, setError] = useState("");

  if (restored)
    return (
      <AfterChange appt={restored} headline="Appointment put back." onDone={onClose} calendar />
    );
  if (canceled)
    return (
      <div className="space-y-3">
        <AfterChange
          appt={appt}
          headline="Appointment canceled."
          onDone={onClose}
          undoing={restore.isPending}
          onUndo={async () => {
            if (busy.current) return;
            busy.current = true;
            setError("");
            try {
              // Canceled appointments cannot be reopened, so the same details are booked again.
              clearCanceledNote(appt.id);
              setRestored(
                await restore.mutateAsync({
                  ...(appt.inquiryId ? { inquiryId: appt.inquiryId } : {}),
                  localDate: appt.localDate,
                  startTime: clockOf(appt.startAt),
                  endTime: clockOf(appt.endAt),
                  vehicle: appt.vehicle,
                  service: appt.service,
                  ...(appt.address ? { address: appt.address } : {}),
                  ...(appt.priceCents !== null ? { priceCents: appt.priceCents } : {}),
                  ...(appt.notes ? { notes: appt.notes } : {}),
                }),
              );
            } catch (e) {
              setError(describeSchedulingError(e));
            } finally {
              busy.current = false;
            }
          }}
        />
        {error && (
          <p role="alert" className="font-semibold text-destructive">
            {error}
          </p>
        )}
      </div>
    );

  const open = appt.status === "confirmed";
  const started = hasStarted(appt);
  const rows: [string, string][] = [
    ["Customer", appt.customerName],
    ["Phone", appt.phone],
    ["Vehicle", appt.vehicle],
    ["Service", appt.service],
    ["Agreed price", formatMoney(appt.priceCents)],
    ["Notes", appt.notes],
  ];
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <StatusPill
          label={ownerAppointmentLabel(appt.status)}
          tone={appt.status === "completed" ? "done" : "confirmed"}
        />
        <p className="font-display text-[1.45rem] leading-tight font-bold text-ink">
          {formatLocalDateLong(appt.localDate)}
        </p>
        <p className="text-ink">{formatTimeRange(appt.startAt, appt.endAt)}</p>
        {appt.address && (
          <p className="flex items-start gap-1.5 text-slate">
            <MapPin className="mt-0.5 size-4 shrink-0 text-teal-deep" aria-hidden="true" />
            {appt.address}
          </p>
        )}
      </div>

      {(appt.phone || appt.address) && (
        <div className="flex gap-2">
          {appt.phone && (
            <>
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
            </>
          )}
          {appt.address && (
            <a
              href={directionsUrl(appt.address)}
              target="_blank"
              rel="noopener noreferrer"
              className={quiet}
            >
              <Navigation className="size-5 text-teal" aria-hidden="true" /> Directions
            </a>
          )}
        </div>
      )}

      <dl className="divide-y divide-line-light rounded-lg border border-line-light bg-white">
        {rows
          .filter(([, v]) => v)
          .map(([l, v]) => (
            <div key={l} className="grid gap-0.5 px-3.5 py-2.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
              <dt className="text-sm font-medium text-muted-ink">{l}</dt>
              <dd className="min-w-0 break-words text-ink">{v}</dd>
            </div>
          ))}
      </dl>

      {appt.inquiryId && (
        <InquiryLink
          id={appt.inquiryId}
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Open {appt.customerName ? `${appt.customerName}'s` : "the customer's"} record
        </InquiryLink>
      )}

      {open && (
        <div className="space-y-2">
          {started && (
            <button
              type="button"
              onClick={() => onComplete(appt)}
              className={btn({ variant: "primary", size: "lg", className: "w-full" })}
            >
              <Check className="size-5" aria-hidden="true" /> Complete job
            </button>
          )}
          <button
            type="button"
            onClick={() => onEdit(appt)}
            className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}
          >
            <PenLine className="size-5" aria-hidden="true" /> Change or reschedule
          </button>
          {!started && (
            <button
              type="button"
              onClick={() => onComplete(appt)}
              className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}
            >
              <Check className="size-5" aria-hidden="true" /> Complete job early
            </button>
          )}
          <AddToCalendar appt={appt} />
          {confirming ? (
            <div className="space-y-3 rounded-lg border-2 border-destructive bg-white p-4">
              <p className="font-semibold text-ink">
                Cancel this appointment? {appt.customerName}'s record stays and the time is free
                again.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cancel.isPending}
                  className="min-h-12 flex-1 rounded-md bg-destructive px-4 font-semibold text-white disabled:opacity-60"
                  onClick={async () => {
                    if (busy.current) return;
                    busy.current = true;
                    setError("");
                    try {
                      await cancel.mutateAsync(appt.id);
                      noteCanceled(appt);
                      setCanceled(true);
                    } catch (e) {
                      setError(describeSchedulingError(e));
                      setConfirming(false);
                    } finally {
                      busy.current = false;
                    }
                  }}
                >
                  {cancel.isPending ? "Canceling…" : "Yes, cancel it"}
                </button>
                <button
                  type="button"
                  className="min-h-12 flex-1 rounded-md border border-input px-4 font-semibold text-ink"
                  onClick={() => setConfirming(false)}
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-md border border-input px-4 font-semibold text-slate"
            >
              Cancel appointment
            </button>
          )}
          {error && (
            <p role="alert" className="font-semibold text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
