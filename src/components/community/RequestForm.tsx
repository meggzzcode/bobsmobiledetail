import { forwardRef, useEffect, useRef, useState } from "react";
import { AlertCircle } from "lucide-react";
import { btn } from "@/components/site/btn";
import {
  SchedulingApiError,
  describeSchedulingError,
  formatLocalDateLong,
  formatTime,
  getTurnstileToken,
  useRequestSlot,
} from "@/features/scheduling";
import type { PublicVisit, ResidentRequestResult } from "@/shared/scheduling-types";
import {
  EMPTY_REQUEST,
  REQUEST_LABEL,
  REQUEST_ORDER,
  communityHref,
  privateQuoteHref,
  validateRequest,
  type RequestErrors,
  type RequestField,
  type RequestFormState,
} from "./lib";
import { CallBob, FieldError, NextSteps } from "./parts";

export const SLOT_TAKEN_MESSAGE =
  "That time has just been taken. Please choose another available appointment.";
export const SLOT_TAKEN_LAST_MESSAGE =
  "That time has just been taken, and no other times are left on this visit. What you typed is kept below.";
export const DISABLED_MESSAGE = "Online requests are not open yet.";

const FOCUS_ID: Record<RequestField, string> = {
  slot: "r-slots",
  name: "r-name",
  phone: "r-phone",
  vehicle: "r-vehicle",
  vehicleColor: "r-color",
  email: "r-email",
  notes: "r-notes",
  suitable: "r-suitable",
};

const input =
  "mt-1.5 block min-h-12 w-full rounded-md border border-input bg-white px-3 text-base text-ink placeholder:text-muted-ink focus:border-teal-deep";

function Req() {
  return (
    <span className="ml-2 align-middle font-sans text-xs font-normal text-muted-ink">Required</span>
  );
}
function Opt() {
  return (
    <span className="ml-2 align-middle font-sans text-xs font-normal text-muted-ink">Optional</span>
  );
}

/** Moves focus to the field an error refers to. The time choice is a group: focus its first selectable time. */
function focusField(k: RequestField) {
  if (k === "slot") {
    const radio = document.querySelector<HTMLInputElement>('input[name="slot"]:not(:disabled)');
    (radio ?? document.getElementById(FOCUS_ID.slot))?.focus();
    return;
  }
  document.getElementById(FOCUS_ID[k])?.focus();
}

const ErrorSummary = forwardRef<HTMLDivElement, { errors: RequestErrors }>(function ErrorSummary(
  { errors },
  ref,
) {
  const keys = REQUEST_ORDER.filter((k) => errors[k]);
  if (!keys.length) return null;
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="alert"
      className="scroll-mt-24 rounded-md border-2 border-destructive bg-white p-4 outline-none focus-visible:ring-2 focus-visible:ring-ink"
      data-testid="request-error-summary"
    >
      <p className="flex items-center gap-2 font-semibold text-destructive">
        <AlertCircle className="size-5 shrink-0" aria-hidden="true" />
        {keys.length === 1 ? "One answer needs attention" : `${keys.length} answers need attention`}
      </p>
      <ul className="mt-2 space-y-0.5">
        {keys.map((k) => (
          <li key={k}>
            <a
              href={`#${FOCUS_ID[k]}`}
              onClick={(e) => {
                e.preventDefault();
                focusField(k);
              }}
              className="inline-flex min-h-11 items-center text-ink underline underline-offset-4"
            >
              {REQUEST_LABEL[k]}: {errors[k]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
});

const freeCountNow = (visit: PublicVisit, taken: ReadonlySet<number>) =>
  visit.slots.filter((s) => s.available && !taken.has(s.index)).length;

export interface RequestSuccess {
  result: ResidentRequestResult;
  slot: { startAt: string; endAt: string };
}

export default function RequestForm({
  communityId,
  quoteRef,
  visit,
  phone,
  onSuccess,
  onSlotTaken,
}: {
  communityId: string;
  quoteRef?: string | null | undefined;
  visit: PublicVisit;
  phone?: string | undefined;
  onSuccess: (s: RequestSuccess) => void;
  /** Told when the chosen time was taken, so the page keeps this form (and what was typed) mounted. */
  onSlotTaken?: () => void;
}) {
  // Personal details live only in component state: never in storage, URLs or analytics.
  const [f, setF] = useState<RequestFormState>(EMPTY_REQUEST);
  const [errors, setErrors] = useState<RequestErrors>({});
  const [taken, setTaken] = useState<ReadonlySet<number>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [closed, setClosed] = useState(false); // server answered "disabled"
  const busy = useRef(false);
  const mutation = useRequestSlot();
  const slotsRef = useRef<HTMLFieldSetElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [failTick, setFailTick] = useState(0);
  const [noticeTick, setNoticeTick] = useState(0);
  const [slotLost, setSlotLost] = useState(false);
  const needsSuitability = visit.suitability.trim().length > 0;
  /** Submitting on a confirmed visit books a confirmed appointment; on a proposed visit it is provisional. */
  const isConfirmedVisit = visit.status === "confirmed";

  const set = <K extends keyof RequestFormState>(k: K, v: RequestFormState[K]) => {
    setF((s) => ({ ...s, [k]: v }));
    const key: RequestField =
      k === "slotIndex" ? "slot" : k === "suitable" ? "suitable" : (k as RequestField);
    if (errors[key])
      setErrors((e) => {
        const n = { ...e };
        delete n[key];
        return n;
      });
  };

  useEffect(() => {
    if (!failTick) return;
    const el = summaryRef.current;
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    el.focus({ preventScroll: true });
  }, [failTick]);

  // A server error (too many attempts, closed, generic failure) shows its alert above the form while the
  // submit button can be screens below: bring it into view and focus it, as the slot-taken path does.
  useEffect(() => {
    if (!noticeTick) return;
    const el = noticeRef.current;
    if (!el) return;
    el.scrollIntoView?.({ block: "start" });
    el.focus({ preventScroll: true });
  }, [noticeTick]);

  const lastLost = slotLost && freeCountNow(visit, taken) === 0;
  const lastLostRef = useRef(false);
  lastLostRef.current = lastLost;
  useEffect(() => {
    if (lastLost) noticeRef.current?.focus();
  }, [lastLost]);

  const isFree = (index: number, available: boolean) => available && !taken.has(index);
  const freeCount = visit.slots.filter((s) => isFree(s.index, s.available)).length;
  const disabled = closed || mutation.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy.current || closed) return; // duplicate-tap guard (state updates lag a tick)
    const errs = validateRequest(f, { needsSuitability });
    setErrors(errs);
    setNotice(null);
    setSlotLost(false);
    const first = REQUEST_ORDER.find((k) => errs[k]);
    if (first) {
      // The summary sits above the form while the submit button can be screens below it: bring the summary
      // into view and focus it (its links then jump to each field). Done after the summary has rendered.
      setFailTick((n) => n + 1);
      return;
    }
    const slot = visit.slots.find((s) => s.index === f.slotIndex);
    if (!slot) return;
    busy.current = true;
    try {
      const turnstileToken = await getTurnstileToken();
      const color = f.vehicleColor.trim();
      const email = f.email.trim();
      const notes = f.notes.trim();
      const result = await mutation.mutateAsync({
        communityId,
        visitId: visit.visitId,
        input: {
          slotIndex: slot.index,
          name: f.name.trim(),
          phone: f.phone.trim(),
          vehicle: f.vehicle.trim(),
          ...(color ? { vehicleColor: color } : {}),
          ...(email ? { email } : {}),
          ...(notes ? { notes } : {}),
          ...(needsSuitability ? { suitableConfirmed: f.suitable } : {}),
          ...(turnstileToken ? { turnstileToken } : {}),
        },
      });
      // Reserved only now, after the call succeeded. Everything typed is dropped from this form.
      setF(EMPTY_REQUEST);
      onSuccess({ result, slot: { startAt: slot.startAt, endAt: slot.endAt } });
    } catch (err) {
      if (err instanceof SchedulingApiError && err.code === "slot_taken") {
        // Keep everything typed; just mark this time unavailable and ask for another.
        setTaken((t) => new Set(t).add(slot.index));
        setF((s) => ({ ...s, slotIndex: null }));
        onSlotTaken?.();
        setNotice(SLOT_TAKEN_MESSAGE);
        setSlotLost(true); // the wording (and focus) follow how many times are left once availability refreshes
        window.setTimeout(() => {
          if (!lastLostRef.current) slotsRef.current?.focus();
        }, 0);
      } else if (err instanceof SchedulingApiError && err.code === "disabled") {
        setClosed(true);
        setNotice(DISABLED_MESSAGE);
        setNoticeTick((n) => n + 1);
      } else {
        setNotice(describeSchedulingError(err));
        setNoticeTick((n) => n + 1);
      }
    } finally {
      busy.current = false;
    }
  }

  const err = (k: RequestField) => (errors[k] ? "border-2 border-destructive" : "");
  const describe = (k: RequestField, hint?: string) =>
    [hint, errors[k] ? `err-${k}` : null].filter(Boolean).join(" ") || undefined;
  const chosen = visit.slots.find((s) => s.index === f.slotIndex);

  return (
    <form onSubmit={submit} noValidate className="space-y-8" aria-busy={mutation.isPending}>
      <ErrorSummary ref={summaryRef} errors={errors} />
      {notice && (
        <div
          ref={noticeRef}
          tabIndex={-1}
          role="alert"
          data-testid="request-notice"
          className="flex scroll-mt-24 items-start gap-2 rounded-md border-2 border-destructive bg-white p-4 font-semibold text-destructive outline-none"
        >
          <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p>
            {slotLost && notice === SLOT_TAKEN_MESSAGE && lastLost
              ? SLOT_TAKEN_LAST_MESSAGE
              : notice}
          </p>
        </div>
      )}

      {freeCount === 0 && (
        <div
          data-testid="request-no-times"
          className="rounded-md border border-line-light bg-stone p-4"
        >
          <p className="font-semibold text-ink">
            {isConfirmedVisit
              ? "All appointment times for this visit are now booked."
              : "All appointment times for this visit have now been requested."}
          </p>
          <p className="mt-1 text-slate">
            You can still request an individual detailing appointment, check the community page for
            future dates, or call Bob.
          </p>
          <NextSteps
            communityHref={communityHref(communityId)}
            attribution={quoteRef ?? undefined}
          />
          <p className="mt-3">
            <CallBob phone={phone} />
          </p>
        </div>
      )}

      <fieldset
        ref={slotsRef}
        id="r-slots"
        tabIndex={-1}
        aria-describedby={errors.slot ? "err-slot" : undefined}
        className="min-w-0 outline-none"
      >
        <legend className="font-display text-[1.65rem] leading-none font-bold text-ink">
          Choose your time
          <Req />
        </legend>
        <p className="mt-2 text-slate">
          {freeCount === 1 ? "1 time is" : `${freeCount} times are`} still available on{" "}
          {formatLocalDateLong(visit.localDate)}.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {visit.slots.map((s) => {
            const free = isFree(s.index, s.available);
            const id = `slot-${s.index}`;
            const selected = f.slotIndex === s.index;
            return (
              <div key={s.index}>
                <input
                  type="radio"
                  name="slot"
                  id={id}
                  className="peer sr-only"
                  checked={selected}
                  disabled={!free || disabled}
                  onChange={() => set("slotIndex", s.index)}
                />
                <label
                  htmlFor={id}
                  className={`flex min-h-16 cursor-pointer flex-col items-center justify-center rounded-md border px-2 py-2 text-center transition-colors duration-(--motion-fast) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-deep ${
                    !free
                      ? "cursor-not-allowed border-line-light bg-stone text-muted-ink"
                      : selected
                        ? "border-teal-deep bg-teal-deep text-white"
                        : "border-input bg-white text-ink hover:border-ink"
                  }`}
                >
                  <span className={`font-display text-2xl font-bold ${free ? "" : "line-through"}`}>
                    {formatTime(s.startAt)}
                  </span>
                  <span className="text-sm">
                    {free ? `to ${formatTime(s.endAt)}` : "Not available"}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
        <FieldError id="err-slot" msg={errors.slot} />
      </fieldset>

      <section aria-labelledby="r-about" className="space-y-5">
        <h3 id="r-about" className="font-display text-[1.65rem] leading-none font-bold text-ink">
          About you and your vehicle
        </h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="r-name" className="font-semibold text-ink">
              Your name
              <Req />
            </label>
            <input
              id="r-name"
              value={f.name}
              onChange={(e) => set("name", e.target.value)}
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="next"
              maxLength={80}
              disabled={disabled}
              aria-invalid={!!errors.name}
              aria-describedby={describe("name")}
              className={`${input} ${err("name")}`}
            />
            <FieldError id="err-name" msg={errors.name} />
          </div>
          <div>
            <label htmlFor="r-phone" className="font-semibold text-ink">
              Mobile phone
              <Req />
            </label>
            <input
              id="r-phone"
              type="tel"
              inputMode="tel"
              value={f.phone}
              onChange={(e) => set("phone", e.target.value)}
              autoComplete="tel"
              enterKeyHint="next"
              placeholder="(770) 555-0123"
              maxLength={20}
              disabled={disabled}
              aria-invalid={!!errors.phone}
              aria-describedby={describe("phone")}
              className={`${input} ${err("phone")}`}
            />
            <FieldError id="err-phone" msg={errors.phone} />
          </div>
          <div>
            <label htmlFor="r-vehicle" className="font-semibold text-ink">
              Vehicle make and model
              <Req />
            </label>
            <input
              id="r-vehicle"
              value={f.vehicle}
              onChange={(e) => set("vehicle", e.target.value)}
              autoCapitalize="words"
              enterKeyHint="next"
              placeholder="Toyota RAV4"
              maxLength={80}
              disabled={disabled}
              aria-invalid={!!errors.vehicle}
              aria-describedby={describe("vehicle")}
              className={`${input} ${err("vehicle")}`}
            />
            <FieldError id="err-vehicle" msg={errors.vehicle} />
          </div>
          <div>
            <label htmlFor="r-color" className="font-semibold text-ink">
              Vehicle color
              <Opt />
            </label>
            <input
              id="r-color"
              value={f.vehicleColor}
              onChange={(e) => set("vehicleColor", e.target.value)}
              enterKeyHint="next"
              maxLength={40}
              disabled={disabled}
              aria-invalid={!!errors.vehicleColor}
              aria-describedby={describe("vehicleColor")}
              className={`${input} ${err("vehicleColor")}`}
            />
            <FieldError id="err-vehicleColor" msg={errors.vehicleColor} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="r-email" className="font-semibold text-ink">
              Email
              <Opt />
            </label>
            <input
              id="r-email"
              type="email"
              inputMode="email"
              value={f.email}
              onChange={(e) => set("email", e.target.value)}
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="next"
              placeholder="name@example.com"
              maxLength={254}
              disabled={disabled}
              aria-invalid={!!errors.email}
              aria-describedby={describe("email")}
              className={`${input} ${err("email")}`}
            />
            <FieldError id="err-email" msg={errors.email} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="r-notes" className="font-semibold text-ink">
              Notes for Bob
              <Opt />
            </label>
            <textarea
              id="r-notes"
              value={f.notes}
              onChange={(e) => set("notes", e.target.value)}
              rows={3}
              maxLength={200}
              disabled={disabled}
              aria-invalid={!!errors.notes}
              aria-describedby={describe("notes", "r-notes-count")}
              className={`${input} py-2 ${err("notes")}`}
            />
            <p id="r-notes-count" className="mt-1 text-sm text-muted-ink">
              {f.notes.length} of 200 characters
            </p>
            <FieldError id="err-notes" msg={errors.notes} />
          </div>
        </div>
      </section>

      {needsSuitability && (
        <div>
          <label
            htmlFor="r-suitable"
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-md border border-line-light bg-stone p-4 text-ink"
          >
            <input
              id="r-suitable"
              type="checkbox"
              checked={f.suitable}
              onChange={(e) => set("suitable", e.target.checked)}
              disabled={disabled}
              aria-invalid={!!errors.suitable}
              aria-describedby={describe("suitable")}
              className="mt-1 size-5 shrink-0 accent-[var(--teal-deep)]"
            />
            <span>My vehicle is suitable for the maintenance service described above.</span>
          </label>
          <FieldError id="err-suitable" msg={errors.suitable} />
          <p className="mt-3 text-sm text-muted-ink">
            Need more extensive detailing?{" "}
            <a
              href={privateQuoteHref(quoteRef ?? undefined)}
              className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
            >
              Request a private detail
            </a>
            .
          </p>
        </div>
      )}
      {!needsSuitability && (
        <p className="text-sm text-muted-ink">
          Need more extensive detailing?{" "}
          <a
            href={privateQuoteHref(quoteRef ?? undefined)}
            className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
          >
            Request a private detail
          </a>
          .
        </p>
      )}

      <div className="border-t border-line-light pt-6">
        {chosen && (
          <p className="mb-3 text-ink" aria-live="polite">
            {isConfirmedVisit ? "Booking" : "Requesting"}{" "}
            <strong>{formatTime(chosen.startAt)}</strong> on {formatLocalDateLong(visit.localDate)}.
          </p>
        )}
        <button
          type="submit"
          disabled={disabled || freeCount === 0}
          className={`${btn({ variant: "primary", size: "lg" })} w-full sm:w-auto`}
        >
          {mutation.isPending
            ? isConfirmedVisit
              ? "Booking your time…"
              : "Sending your request…"
            : isConfirmedVisit
              ? "Book this time"
              : "Request this time"}
        </button>
        <p className="mt-3 text-sm text-muted-ink">
          No account, address or payment needed. Your details are used only to arrange this
          appointment.
        </p>
      </div>
    </form>
  );
}
