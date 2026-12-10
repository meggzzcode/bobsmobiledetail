import { useEffect, useRef, useState } from "react";
import { CalendarCheck, Info } from "lucide-react";
import {
  SchedulingApiError,
  describeSchedulingError,
  formatLocalDateLong,
  formatTime,
  formatTimeRange,
  todayLocal,
  useCreatePrivate,
  useSchedule,
  useUpdateAppointment,
} from "@/features/scheduling";
import type { Appointment } from "@/shared/scheduling-types";
import { services } from "@/content";
import { btn } from "@/components/site/btn";
import { normalizePhone } from "@/shared/normalize";
import { localToUtc } from "@/shared/scheduling";
import { findClashes, nextFreeStart } from "./conflicts";
import type { AddPrefill } from "./agenda";
import { prefillFromInquiry } from "./agenda";
import { CustomerPicker } from "./customers";
import { AfterChange } from "./AfterChange";
import { areaField, field, labelCls } from "./Sheet";
import {
  DURATIONS,
  addToTime,
  centsToDollars,
  clockOf,
  dollarsToCents,
  durationBetween,
  fromMin,
  toMin,
} from "./time";

type Customer =
  { t: "none" } | { t: "existing"; id: string; name: string; phone: string } | { t: "new" };

const DEFAULT_START = "09:00";
const DEFAULT_DURATION = 120;

/**
 * Where a NEW appointment starts: today means "the next half hour after now" (never a time that has passed),
 * any other day starts at 9:00. Before 7:00 or after 18:00 it falls back to 9:00.
 */
export function defaultStartFor(date: string, today: string, nowClock: string): string {
  if (date !== today) return DEFAULT_START;
  const m = Math.ceil((toMin(nowClock) + 1) / 30) * 30;
  return m < 7 * 60 || m > 18 * 60 ? DEFAULT_START : fromMin(m);
}
const serviceNames = services.map((s) => s.name);

/** Add (from a customer record or from scratch) or change a private appointment. */
export function AppointmentForm({
  prefill,
  editing,
  onClose,
  onSaved,
}: {
  prefill?: AddPrefill | undefined;
  editing?: Appointment;
  onClose: () => void;
  /** Called once the appointment exists, so the sheet heading can say so. */
  onSaved?: () => void;
}) {
  const today = todayLocal();
  const create = useCreatePrivate();
  const update = useUpdateAppointment();
  const busy = useRef(false);
  const startRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  const [customer, setCustomer] = useState<Customer>(() =>
    editing
      ? {
          t: "existing",
          id: editing.inquiryId ?? "",
          name: editing.customerName,
          phone: editing.phone,
        }
      : prefill?.inquiryId
        ? {
            t: "existing",
            id: prefill.inquiryId,
            name: prefill.customerName ?? "",
            phone: prefill.phone ?? "",
          }
        : { t: "none" },
  );
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [date, setDate] = useState(
    editing?.localDate ?? prefill?.date ?? prefill?.preference?.date ?? today,
  );
  const dateTouched = useRef(false);
  const [start, setStart] = useState(() =>
    editing
      ? clockOf(editing.startAt)
      : defaultStartFor(
          editing ? "" : (prefill?.date ?? prefill?.preference?.date ?? today),
          today,
          clockOf(new Date().toISOString()),
        ),
  );
  const [end, setEnd] = useState(() =>
    editing
      ? clockOf(editing.endAt)
      : (addToTime(start, DEFAULT_DURATION) ??
        addToTime(DEFAULT_START, DEFAULT_DURATION) ??
        "11:00"),
  );
  // The owner's own choice of start time always wins over the suggested free slot.
  const startTouched = useRef(false);
  const autoMoved = useRef(false);
  const [service, setService] = useState(editing?.service ?? prefill?.service ?? "");
  const [vehicle, setVehicle] = useState(editing?.vehicle ?? prefill?.vehicle ?? "");
  const [address, setAddress] = useState(editing?.address ?? prefill?.address ?? "");
  const [price, setPrice] = useState(
    editing ? centsToDollars(editing.priceCents) : centsToDollars(prefill?.agreedCents),
  );
  const [notes, setNotes] = useState(editing?.notes ?? prefill?.notes ?? "");
  const [pref, setPref] = useState(prefill?.preference);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState<{ appt: Appointment; verb: "saved" | "changed" } | null>(null);

  const duration = durationBetween(start, end);
  const dayToCheck = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today;
  const day = useSchedule(dayToCheck, dayToCheck);
  const clashes = customer.t === "none" ? [] : findClashes(day.data, date, start, end, editing?.id);
  const freeStart =
    clashes.length > 0
      ? nextFreeStart(
          day.data,
          date,
          start,
          duration && duration > 0 ? duration : DEFAULT_DURATION,
          editing?.id,
        )
      : null;
  const pending = create.isPending || update.isPending;

  // A failed save puts its message where it can be read, not off-screen at the bottom of a long sheet.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  // A new appointment opens on the next free slot, not on a time that is taken (moved once, never after the owner chose).
  useEffect(() => {
    if (editing || startTouched.current || autoMoved.current || !freeStart) return;
    autoMoved.current = true;
    const len = duration && duration > 0 ? duration : DEFAULT_DURATION;
    setStart(freeStart);
    setEnd(addToTime(freeStart, len) ?? end);
  }, [editing, freeStart, duration, end]);

  const setStartKeepingLength = (v: string) => {
    const len = duration && duration > 0 ? duration : DEFAULT_DURATION;
    setStart(v);
    setEnd(addToTime(v, len) ?? end);
  };

  if (saved)
    return (
      <AfterChange
        appt={saved.appt}
        headline={saved.verb === "saved" ? "Appointment saved." : "Appointment changed."}
        onDone={onClose}
        calendar
        announceOnly
      />
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy.current || pending) return;
    setConflict(false);
    if (customer.t === "none") return setError("Choose who the appointment is for.");
    if (customer.t === "new") {
      if (!newName.trim()) return setError("Enter the customer's name.");
      if (normalizePhone(newPhone).length !== 10)
        return setError("Enter the customer's 10-digit phone number.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Choose a date.");
    if (!start) return setError("Choose a start time.");
    if (duration === null || duration < 5) return setError("The end time must be after the start.");
    if (!service.trim()) return setError("Choose or type the service.");
    const cents = dollarsToCents(price);
    if (cents === "bad") return setError("Enter the price as dollars, like 125 or 125.50.");
    setError("");
    busy.current = true;
    try {
      if (editing) {
        const appt = await update.mutateAsync({
          id: editing.id,
          patch: {
            localDate: date,
            startTime: start,
            endTime: end,
            service: service.trim(),
            vehicle: vehicle.trim(),
            address: address.trim(),
            priceCents: cents,
            notes: notes.trim(),
          },
        });
        setSaved({ appt, verb: "changed" });
        onSaved?.();
      } else {
        const appt = await create.mutateAsync({
          ...(customer.t === "existing"
            ? { inquiryId: customer.id }
            : { newCustomer: { name: newName.trim(), phone: newPhone.trim() } }),
          localDate: date,
          startTime: start,
          endTime: end,
          service: service.trim(),
          vehicle: vehicle.trim(),
          ...(address.trim() ? { address: address.trim() } : {}),
          // An existing customer always sends the price (null = "no agreed amount"), so a quote that was
          // communicated can never silently refill an amount the owner cleared.
          ...(customer.t === "existing" || cents !== null ? { priceCents: cents } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        });
        setSaved({ appt, verb: "saved" });
        onSaved?.();
      }
    } catch (err) {
      if (err instanceof SchedulingApiError && err.code === "conflict") setConflict(true);
      setError(describeSchedulingError(err));
    } finally {
      busy.current = false;
    }
  };

  const chooseExisting = (i: Parameters<typeof prefillFromInquiry>[0]) => {
    const p = prefillFromInquiry(i, today);
    setCustomer({ t: "existing", id: i.id, name: p.customerName ?? "", phone: p.phone ?? "" });
    setService((s) => s || p.service || "");
    setNotes((n) => n || p.notes || "");
    setVehicle((v) => v || p.vehicle || "");
    setAddress((a) => a || p.address || "");
    setPref(p.preference);
    // Their preferred day is the starting point unless the owner already chose a date.
    if (p.preference && !dateTouched.current) setDate(p.preference.date);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {customer.t === "none" && (
        <CustomerPicker onPick={chooseExisting} onNew={() => setCustomer({ t: "new" })} />
      )}
      {customer.t === "new" && (
        <fieldset className="space-y-3">
          <legend className="font-semibold text-ink">New customer</legend>
          <div className="space-y-1">
            <label htmlFor="ap-new-name" className={labelCls}>
              Name
            </label>
            <input
              id="ap-new-name"
              className={field}
              autoComplete="off"
              maxLength={80}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ap-new-phone" className={labelCls}>
              Phone
            </label>
            <input
              id="ap-new-phone"
              className={field}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              maxLength={20}
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={() => setCustomer({ t: "none" })}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
          >
            Pick an existing customer instead
          </button>
        </fieldset>
      )}
      {customer.t === "existing" && (
        <div className="flex items-center justify-between gap-3 rounded-md border border-line-light bg-white px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink" data-testid="appt-customer">
              {customer.name || "Customer"}
            </p>
            {customer.phone && <p className="truncate text-sm text-slate">{customer.phone}</p>}
          </div>
          {!editing && !prefill?.inquiryId && (
            <button
              type="button"
              onClick={() => setCustomer({ t: "none" })}
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              Change
            </button>
          )}
        </div>
      )}

      {customer.t !== "none" && (
        <>
          {pref && !editing && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border-l-4 border-teal-deep bg-white p-3 text-sm text-ink">
              <Info className="size-4 shrink-0 text-teal-deep" aria-hidden="true" />
              <span>
                They asked for <strong>{pref.label}</strong>. That is a request, not an appointment.
              </span>
              {date !== pref.date && (
                <button
                  type="button"
                  onClick={() => {
                    dateTouched.current = true;
                    setDate(pref.date);
                  }}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                >
                  Use this date
                </button>
              )}
            </p>
          )}

          <div className="space-y-1">
            <label htmlFor="ap-service" className={labelCls}>
              Service
            </label>
            <input
              id="ap-service"
              className={field}
              list="ap-services"
              autoComplete="off"
              maxLength={120}
              value={service}
              onChange={(e) => setService(e.target.value)}
            />
            <datalist id="ap-services">
              {serviceNames.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <label htmlFor="ap-vehicle" className={labelCls}>
              Vehicle <span className="font-normal text-muted-ink">(optional)</span>
            </label>
            <input
              id="ap-vehicle"
              className={field}
              autoComplete="off"
              maxLength={80}
              value={vehicle}
              onChange={(e) => setVehicle(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1 sm:col-span-1">
              <label htmlFor="ap-date" className={labelCls}>
                Date
              </label>
              <input
                id="ap-date"
                type="date"
                required
                className={field}
                min={editing ? undefined : today}
                value={date}
                onChange={(e) => {
                  dateTouched.current = true;
                  setDate(e.target.value);
                }}
              />
              {/^\d{4}-\d{2}-\d{2}$/.test(date) && (
                <p className="text-xs text-muted-ink">{formatLocalDateLong(date)}</p>
              )}
            </div>
            <div className="space-y-1">
              <label htmlFor="ap-start" className={labelCls}>
                Starts
              </label>
              <input
                id="ap-start"
                ref={startRef}
                type="time"
                required
                step={300}
                className={field}
                value={start}
                onChange={(e) => {
                  startTouched.current = true;
                  setStartKeepingLength(e.target.value);
                }}
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ap-end" className={labelCls}>
                Ends
              </label>
              <input
                id="ap-end"
                type="time"
                required
                step={300}
                className={field}
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>
          <div role="group" aria-label="How long" className="flex flex-wrap gap-2">
            {DURATIONS.map((d) => (
              <button
                key={d.min}
                type="button"
                aria-pressed={duration === d.min}
                onClick={() => setEnd(addToTime(start, d.min) ?? end)}
                className={`inline-flex min-h-11 items-center rounded-full border-2 px-3.5 text-sm font-semibold ${duration === d.min ? "border-teal-deep bg-teal-deep text-white" : "border-line-light bg-white text-ink"}`}
              >
                {d.label}
              </button>
            ))}
          </div>
          {clashes.length > 0 && (
            <div
              role="status"
              data-testid="time-clash"
              className="space-y-2 rounded-md border-l-4 border-pink-deep bg-white p-3 text-sm text-ink"
            >
              <p className="font-semibold">
                This time overlaps {clashes.map((c) => c.text).join("; ")}.
              </p>
              {freeStart && (
                <button
                  type="button"
                  data-testid="use-free-time"
                  onClick={() => {
                    startTouched.current = true;
                    setStartKeepingLength(freeStart);
                  }}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                >
                  Use {formatTime(localToUtc(date, freeStart))} instead
                </button>
              )}
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="ap-address" className={labelCls}>
              Where <span className="font-normal text-muted-ink">(optional)</span>
            </label>
            <input
              id="ap-address"
              className={field}
              autoComplete="off"
              maxLength={300}
              placeholder="Street address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="ap-price" className={labelCls}>
              Agreed price, in dollars{" "}
              <span className="font-normal text-muted-ink">(optional)</span>
            </label>
            <input
              id="ap-price"
              className={field}
              inputMode="decimal"
              autoComplete="off"
              maxLength={10}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              aria-describedby="ap-price-note"
            />
            <p id="ap-price-note" data-testid="ap-price-note" className="text-xs text-muted-ink">
              {!editing &&
              prefill?.agreedCents != null &&
              price === centsToDollars(prefill.agreedCents)
                ? `${prefill.agreedNote ?? "From the quote you gave the customer."} `
                : ""}
              This is the amount you agreed with the customer. It is not counted as revenue until
              you complete the job and record what was charged.
            </p>
            {!editing &&
              prefill?.agreedCents == null &&
              prefill?.draftQuoteCents != null &&
              price === "" && (
                <button
                  type="button"
                  data-testid="use-draft-quote"
                  onClick={() => setPrice(centsToDollars(prefill.draftQuoteCents))}
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
                >
                  Use my draft quote amount (${centsToDollars(prefill.draftQuoteCents)})
                </button>
              )}
          </div>
          <div className="space-y-1">
            <label htmlFor="ap-notes" className={labelCls}>
              Notes{" "}
              <span className="font-normal text-muted-ink">(optional, only you see these)</span>
            </label>
            <textarea
              id="ap-notes"
              rows={3}
              maxLength={500}
              className={areaField}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {error && (
            <div
              role="alert"
              ref={errorRef}
              tabIndex={-1}
              className="space-y-2 rounded-md border-2 border-destructive bg-white p-3 outline-none"
            >
              <p className="font-semibold text-destructive">{error}</p>
              {conflict && (
                <button
                  type="button"
                  onClick={() => startRef.current?.focus()}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                >
                  Pick another time
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={pending}
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <CalendarCheck className="size-5" aria-hidden="true" />
            {pending ? "Saving…" : editing ? "Save changes" : "Save appointment"}
          </button>
          {editing && (
            <p className="text-sm text-muted-ink">
              Currently {formatLocalDateLong(editing.localDate)},{" "}
              {formatTimeRange(editing.startAt, editing.endAt)}.
            </p>
          )}
        </>
      )}
      {customer.t === "none" && error && (
        <p role="alert" className="font-semibold text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
