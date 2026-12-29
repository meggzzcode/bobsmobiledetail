import { Link } from "@tanstack/react-router";
import { partnerLink } from "@/features/manager/links";
import { MessageSquare, Phone } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LoadGate } from "@/components/manager/ui";
import { btn } from "@/components/site/btn";
import { business } from "@/content";
import { useInquiry } from "@/features/manager/source";
import {
  describeSchedulingError,
  directionsUrl,
  formatLocalDateLong,
  formatMoney,
  formatTimeRange,
  ownerAppointmentLabel,
  smsUrl,
  telUrl,
  todayLocal,
  useAddReservation,
  useCancelAppointment,
  useCancelVisit,
  useCloseVisit,
  useCommunitySettings,
  useConfirmVisit,
  useMoveAppointment,
  useVisit,
} from "@/features/scheduling";
import { requestCount } from "@/features/toolkit/growth-model";
import { communityUrl, promoOrigin, visitUrl } from "@/features/toolkit/promo/links";
import {
  announcement,
  customerMessage,
  deadlineText,
  promoState,
} from "@/features/toolkit/promo/wording";
import { isValidPhone } from "@/shared/inquiry";
import type {
  Appointment,
  CommunitySettings,
  VisitWithAppointments,
} from "@/shared/scheduling-types";
import { CompleteSheet } from "./CompleteSheet";
import { ReceiptActions } from "@/components/manager/ReceiptActions";
import { PartnerPromo } from "./PartnerPromo";
import { VisitForm } from "./VisitForm";
import { ActionRow, Field, Notice, OwnerOnly, Section, card, field, area, small } from "./kit";
import { CopyButton } from "@/features/toolkit/ui/CopyButton";

const OCCUPYING = ["requested", "confirmed", "completed"];
const occupying = (a: Appointment) => OCCUPYING.includes(a.status);

/** Plain decision panel: heading takes focus, two clear buttons. */
function Decision({
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
  busy,
  disabled,
  danger,
  error,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy: boolean;
  disabled?: boolean;
  danger?: boolean;
  error: string;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      role="group"
      aria-labelledby="decision-h"
      className="space-y-3 rounded-lg border-2 border-ink bg-white p-4"
    >
      <h3
        id="decision-h"
        ref={ref}
        tabIndex={-1}
        className="font-display text-[1.35rem] font-bold text-ink outline-none"
      >
        {title}
      </h3>
      <div className="space-y-2 text-[0.95rem] text-slate">{children}</div>
      {error && <Notice tone="warn">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || disabled}
          onClick={onConfirm}
          className={
            danger
              ? "inline-flex min-h-11 items-center rounded-md bg-destructive px-4 text-sm font-semibold text-white disabled:opacity-50"
              : btn({ variant: "primary", size: "sm" })
          }
        >
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          Go back
        </button>
      </div>
    </div>
  );
}

function AddReservation({ v }: { v: VisitWithAppointments }) {
  const add = useAddReservation();
  const free = v.slots.filter(
    (s) => !v.appointments.some((a) => a.slotIndex === s.index && occupying(a)),
  );
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ slot: "", name: "", phone: "", vehicle: "", notes: "" });
  const [errs, setErrs] = useState<Partial<Record<"slot" | "name" | "phone" | "vehicle", string>>>(
    {},
  );
  const [error, setError] = useState("");
  if (!free.length) return null;
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={btn({ variant: "outlineLight", size: "sm" })}
      >
        Add reservation
      </button>
    );
  const set =
    (k: keyof typeof f) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setF((x) => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const er: typeof errs = {};
    if (f.slot === "") er.slot = "Choose an available time.";
    if (!f.name.trim()) er.name = "Enter the customer's name.";
    if (!isValidPhone(f.phone)) er.phone = "Enter a 10-digit phone number.";
    if (!f.vehicle.trim()) er.vehicle = "Enter the vehicle.";
    setErrs(er);
    if (Object.keys(er).length) return;
    setError("");
    try {
      await add.mutateAsync({
        visitId: v.id,
        input: {
          slotIndex: Number(f.slot),
          vehicle: f.vehicle.trim(),
          ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
          newCustomer: { name: f.name.trim(), phone: f.phone.trim() },
        },
      });
      setF({ slot: "", name: "", phone: "", vehicle: "", notes: "" });
      setOpen(false);
    } catch (err) {
      setError(describeSchedulingError(err));
    }
  }
  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className={card}
      aria-label="Add a reservation"
    >
      <h3 className="font-semibold text-ink">Add reservation</h3>
      <Field id="r-slot" label="Time" error={errs.slot}>
        <select id="r-slot" className={field} value={f.slot} onChange={set("slot")}>
          <option value="">Choose a time</option>
          {free.map((s) => (
            <option key={s.index} value={s.index}>
              {formatTimeRange(s.startAt, s.endAt)}
            </option>
          ))}
        </select>
      </Field>
      <Field id="r-name" label="Customer name" error={errs.name}>
        <input id="r-name" className={field} maxLength={80} value={f.name} onChange={set("name")} />
      </Field>
      <Field id="r-phone" label="Phone" error={errs.phone}>
        <input id="r-phone" type="tel" className={field} value={f.phone} onChange={set("phone")} />
      </Field>
      <Field id="r-vehicle" label="Vehicle" error={errs.vehicle}>
        <input
          id="r-vehicle"
          className={field}
          maxLength={80}
          value={f.vehicle}
          onChange={set("vehicle")}
        />
      </Field>
      <Field id="r-notes" label="Notes (optional)">
        <textarea
          id="r-notes"
          rows={2}
          className={area}
          maxLength={500}
          value={f.notes}
          onChange={set("notes")}
        />
      </Field>
      {error && <Notice tone="warn">{error}</Notice>}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={add.isPending}
          className={btn({ variant: "primary", size: "sm" })}
        >
          Save reservation
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={btn({ variant: "outlineLight", size: "sm" })}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function SlotRow({
  v,
  slot,
  a,
  today,
}: {
  v: VisitWithAppointments;
  slot: VisitWithAppointments["slots"][number];
  a: Appointment | undefined;
  today: string;
}) {
  const move = useMoveAppointment();
  const cancel = useCancelAppointment();
  const [mode, setMode] = useState<"" | "complete" | "move" | "cancel">("");
  const [target, setTarget] = useState("");
  const [error, setError] = useState("");
  const free = v.slots.filter(
    (s) => !v.appointments.some((x) => x.slotIndex === s.index && occupying(x)),
  );
  const confirmed = v.status === "confirmed";
  return (
    <li className="space-y-2 rounded-lg border border-line-light bg-white p-3" data-testid="slot">
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-semibold text-ink">{formatTimeRange(slot.startAt, slot.endAt)}</p>
        {a && (
          <span className="rounded-full border border-ink/30 px-2 py-0.5 text-xs font-semibold text-ink">
            {ownerAppointmentLabel(a.status)}
          </span>
        )}
      </div>
      {!a ? (
        <p className="text-slate">Available.</p>
      ) : (
        <>
          <div className="text-[0.95rem] text-slate">
            <p>
              <span className="font-semibold text-ink">{a.customerName}</span>
            </p>
            <p>{a.vehicle}</p>
            {a.notes && <p>{a.notes}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {a.phone && (
              <>
                <a href={telUrl(a.phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
                  <Phone className="size-4" aria-hidden="true" /> Call
                </a>
                <a href={smsUrl(a.phone)} className={btn({ variant: "outlineLight", size: "sm" })}>
                  <MessageSquare className="size-4" aria-hidden="true" /> Text
                </a>
              </>
            )}
            {confirmed && a.status === "confirmed" && (
              <>
                {v.localDate <= today ? (
                  <button type="button" className={small} onClick={() => setMode("complete")}>
                    Complete job
                  </button>
                ) : null}
                <button type="button" className={small} onClick={() => setMode("move")}>
                  Move to another slot
                </button>
                <button type="button" className={small} onClick={() => setMode("cancel")}>
                  Cancel
                </button>
              </>
            )}
          </div>
          {a.status === "completed" && (
            <ReceiptActions jobRef={a.id} name={a.customerName} phone={a.phone} />
          )}
          {mode === "complete" && (
            <CompleteSheet
              appointment={a}
              onDone={() => setMode("")}
              onCancel={() => setMode("")}
            />
          )}
          {mode === "move" && (
            <div className="space-y-2 rounded-lg bg-secondary p-3">
              <label htmlFor={`mv-${a.id}`} className="text-sm font-medium text-slate">
                Move {a.customerName} to
              </label>
              <select
                id={`mv-${a.id}`}
                className={field}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Choose a time</option>
                {free.map((s) => (
                  <option key={s.index} value={s.index}>
                    {formatTimeRange(s.startAt, s.endAt)}
                  </option>
                ))}
              </select>
              {error && <Notice tone="warn">{error}</Notice>}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={target === "" || move.isPending}
                  className={btn({ variant: "primary", size: "sm" })}
                  onClick={() => {
                    setError("");
                    move.mutate(
                      { id: a.id, slotIndex: Number(target) },
                      {
                        onSuccess: () => setMode(""),
                        onError: (e) => setError(describeSchedulingError(e)),
                      },
                    );
                  }}
                >
                  Move
                </button>
                <button
                  type="button"
                  className={btn({ variant: "outlineLight", size: "sm" })}
                  onClick={() => setMode("")}
                >
                  Not now
                </button>
              </div>
            </div>
          )}
          {mode === "cancel" && (
            <div className="space-y-2 rounded-lg bg-secondary p-3">
              <p className="font-semibold text-ink">Cancel {a.customerName}&rsquo;s appointment?</p>
              {error && <Notice tone="warn">{error}</Notice>}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cancel.isPending}
                  className="inline-flex min-h-11 items-center rounded-md bg-destructive px-4 text-sm font-semibold text-white"
                  onClick={() =>
                    cancel.mutate(a.id, {
                      onSuccess: () => setMode(""),
                      onError: (e) => setError(describeSchedulingError(e)),
                    })
                  }
                >
                  Cancel appointment
                </button>
                <button
                  type="button"
                  className={btn({ variant: "outlineLight", size: "sm" })}
                  onClick={() => setMode("")}
                >
                  Keep it
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
}

function Directions({ s }: { s: CommunitySettings | undefined }) {
  if (!s) return null;
  const any = s.address || s.publicWorkArea || s.privateAccess || s.utilities;
  if (!any) return null;
  return (
    <section aria-labelledby="dir-h" className={card} data-testid="directions">
      <h2 id="dir-h" className="font-display text-[1.5rem] font-bold text-ink">
        Getting there
      </h2>
      <dl className="space-y-2 text-[0.95rem]">
        {s.address && (
          <div>
            <dt className="font-semibold text-ink">Address</dt>
            <dd className="text-slate">
              {s.address}{" "}
              <a
                href={directionsUrl(s.address)}
                className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-2"
              >
                Directions
              </a>
            </dd>
          </div>
        )}
        {s.publicWorkArea && (
          <div>
            <dt className="font-semibold text-ink">Where you work</dt>
            <dd className="text-slate">{s.publicWorkArea}</dd>
          </div>
        )}
        {s.privateAccess && (
          <div>
            <dt className="font-semibold text-ink">
              Access <OwnerOnly />
            </dt>
            <dd className="text-slate">{s.privateAccess}</dd>
          </div>
        )}
        {s.utilities && (
          <div>
            <dt className="font-semibold text-ink">
              Water and power <OwnerOnly />
            </dt>
            <dd className="text-slate">{s.utilities}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function Communication({
  v,
  name,
  s,
}: {
  v: VisitWithAppointments;
  name: string;
  s: CommunitySettings | undefined;
}) {
  const origin = promoOrigin();
  const cUrl = s?.communityId ? communityUrl(origin, s.communityId) : "";
  const ctx = {
    businessName: business.name,
    communityName: name,
    communityUrl: cUrl,
    visitUrl: s?.communityId ? visitUrl(origin, s.communityId, v.publicId) : cUrl,
  };
  const text = announcement(v, ctx);
  const affected = v.appointments.filter((a) =>
    v.status === "confirmed"
      ? a.status === "confirmed" || a.status === "completed"
      : a.status === "not_proceeding" || a.status === "canceled",
  );
  return (
    <Section
      id="comm-h"
      title="Tell people"
      intro="Nothing is sent for you. Copy or share this yourself, then contact each person who asked."
    >
      <div className={card} data-testid="announcement">
        <h3 className="font-semibold text-ink">Announcement</h3>
        <pre
          tabIndex={0}
          className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md bg-secondary p-3 font-sans text-[0.95rem] leading-relaxed text-ink"
        >
          {text}
        </pre>
        <ActionRow text={text} copyLabel="Copy announcement" email={null} title="Community visit" />
        {!origin.final && (
          <p className="text-sm text-slate">
            The links in this text are a preview until your public website address is set up.
          </p>
        )}
      </div>
      {affected.length > 0 && (
        <div className="space-y-2" data-testid="affected">
          <h3 className="font-semibold text-ink">
            {v.status === "confirmed"
              ? "People whose time is confirmed"
              : "People who asked for a time"}{" "}
            ({affected.length})
          </h3>
          <ul className="space-y-2">
            {affected.map((a) => (
              <li key={a.id} className="space-y-2 rounded-lg border border-line-light bg-white p-3">
                <p className="font-semibold text-ink">
                  {a.customerName} <span className="font-normal text-slate">· {a.vehicle}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {a.phone && (
                    <>
                      <a
                        href={telUrl(a.phone)}
                        className={btn({ variant: "outlineLight", size: "sm" })}
                      >
                        <Phone className="size-4" aria-hidden="true" /> Call
                      </a>
                      <a
                        href={smsUrl(a.phone)}
                        className={btn({ variant: "outlineLight", size: "sm" })}
                      >
                        <MessageSquare className="size-4" aria-hidden="true" /> Text
                      </a>
                    </>
                  )}
                  <CopyButton
                    text={customerMessage(v, a, ctx)}
                    label="Copy message"
                    variant="outlineLight"
                  />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

function Review({ v, partnerName }: { v: VisitWithAppointments; partnerName: string }) {
  const s = useCommunitySettings(v.partnerId).data;
  const confirm = useConfirmVisit();
  const close = useCloseVisit();
  const cancel = useCancelVisit();
  const [panel, setPanel] = useState<"" | "confirm" | "close" | "cancel" | "edit">("");
  const [error, setError] = useState("");
  const name = s?.publicName || partnerName;
  const now = new Date();
  const expired = v.status === "proposed" && now.toISOString() >= v.deadlineAt;
  const n = requestCount(v);
  const isProposed = v.status === "proposed" && !expired;
  const today = todayLocal();
  const bySlot = (i: number) => v.appointments.find((a) => a.slotIndex === i && occupying(a));
  const heading =
    expired || (v.status === "closed" && v.closeReason === "deadline")
      ? "Closed: deadline passed"
      : v.status === "closed"
        ? "Closed without confirming"
        : v.status === "canceled"
          ? "Canceled"
          : v.status === "confirmed"
            ? "Confirmed"
            : v.status === "completed"
              ? "Completed"
              : "Proposed";
  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      setPanel("");
    } catch (e) {
      setError(describeSchedulingError(e));
    }
  }
  return (
    <div className="space-y-8 lg:max-w-3xl">
      <div className="space-y-2">
        <Link
          {...partnerLink(v.partnerId)}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-ink underline underline-offset-4"
        >
          ← {partnerName}
        </Link>
        <h1 className="font-display text-[2.2rem] font-bold leading-none text-ink">{name}</h1>
        <p className="font-semibold text-ink" data-testid="visit-status">
          {heading}
        </p>
      </div>

      <dl className={`${card} text-[0.95rem]`} data-testid="visit-summary">
        <Row k="Date" v={formatLocalDateLong(v.localDate)} />
        <Row k="Window" v={formatTimeRange(v.startAt, v.endAt)} />
        <Row
          k="Service"
          v={`${v.service.name} · ${formatMoney(v.service.priceCents)} per vehicle`}
        />
        <Row k="Decide by" v={deadlineText(v)} />
        <Row
          k="Times"
          v={`${n} ${isProposed ? "requested" : "booked"} of ${v.slots.length} times · ${v.slots.length - n} still open`}
        />
      </dl>

      {/* The decision comes first: it is why the owner opened this page. */}
      {isProposed && panel !== "edit" && (
        <Section id="decide-h" title="Your decision">
          {panel === "confirm" ? (
            <Decision
              title="Confirm this visit?"
              confirmLabel="Confirm visit"
              busy={confirm.isPending}
              disabled={n === 0}
              error={error}
              onCancel={() => setPanel("")}
              onConfirm={() => void run(() => confirm.mutateAsync(v.id))}
            >
              <p>
                {formatLocalDateLong(v.localDate)}, {formatTimeRange(v.startAt, v.endAt)}
              </p>
              <p>
                Requests so far: <strong>{n}</strong>. Remaining times:{" "}
                <strong>{v.slots.length - n}</strong>.
              </p>
              <p>One tap confirms every request. You will then be able to tell people.</p>
              {n === 0 && <p>You can confirm once at least one time has been requested.</p>}
            </Decision>
          ) : panel === "close" ? (
            <Decision
              title="Close without confirming?"
              confirmLabel="Close visit"
              busy={close.isPending}
              error={error}
              onCancel={() => setPanel("")}
              onConfirm={() => void run(() => close.mutateAsync(v.id))}
            >
              <p>The visit will not go ahead and the public page stops taking requests.</p>
              {n > 0 && (
                <p>
                  {n} {n === 1 ? "person" : "people"} will need to hear that it is not going ahead.
                </p>
              )}
            </Decision>
          ) : (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                className={btn({ variant: "primary", size: "lg" })}
                onClick={() => setPanel("confirm")}
              >
                Confirm visit
              </button>
              <button
                type="button"
                className={btn({ variant: "outlineLight", size: "lg" })}
                onClick={() => setPanel("close")}
              >
                Close without confirming
              </button>
            </div>
          )}
          {panel === "" &&
            (n === 0 ? (
              <button type="button" className={small} onClick={() => setPanel("edit")}>
                Change visit details
              </button>
            ) : (
              <p className="text-sm text-slate">
                This visit has requests, so its details can no longer be changed. If something must
                change, close it and arrange a new visit.
              </p>
            ))}
        </Section>
      )}

      {v.status === "confirmed" && <Directions s={s} />}

      {panel === "edit" && isProposed && n === 0 ? (
        <Section id="edit-h" title="Change visit details">
          <VisitForm partnerId={v.partnerId} partnerName={name} mode={{ kind: "edit", visit: v }} />
          <button type="button" className={small} onClick={() => setPanel("")}>
            Keep the details as they are
          </button>
        </Section>
      ) : isProposed || v.status === "confirmed" || v.status === "completed" ? (
        <Section id="appts-h" title={v.status === "confirmed" ? "Appointments" : "Requested times"}>
          <ul className="space-y-2">
            {v.slots.map((sl) => (
              <SlotRow key={sl.index} v={v} slot={sl} a={bySlot(sl.index)} today={today} />
            ))}
          </ul>
          {(isProposed || v.status === "confirmed") && <AddReservation v={v} />}
          {v.status === "confirmed" && v.localDate > today && (
            <p className="text-sm text-slate">
              &ldquo;Complete job&rdquo; appears on the day of the visit.
            </p>
          )}
        </Section>
      ) : null}

      {expired && (
        <Notice>
          The decision deadline has passed, so this visit closed itself and cannot be confirmed. You
          can arrange a new visit from the partnership.
        </Notice>
      )}

      {v.status === "confirmed" && (
        <Section id="cancel-h" title="If plans change">
          {panel === "cancel" ? (
            <Decision
              title="Cancel this whole visit?"
              confirmLabel="Cancel visit"
              danger
              busy={cancel.isPending}
              error={error}
              onCancel={() => setPanel("")}
              onConfirm={() => void run(() => cancel.mutateAsync(v.id))}
            >
              <p>
                All {n} confirmed {n === 1 ? "appointment is" : "appointments are"} canceled and the
                public page stops taking requests. You cannot undo this.
              </p>
              <p>
                Nobody is told automatically. After canceling you can contact each person yourself.
              </p>
            </Decision>
          ) : (
            <button type="button" className={small} onClick={() => setPanel("cancel")}>
              Cancel this visit
            </button>
          )}
        </Section>
      )}

      {(v.status === "confirmed" ||
        v.status === "closed" ||
        v.status === "canceled" ||
        expired) && <Communication v={v} name={name} s={s} />}

      {(isProposed || v.status === "confirmed") && promoState(v) !== "ended" && (
        <details className="rounded-lg border border-line-light bg-white">
          <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold text-ink">
            Promote this visit: link, QR code and flyer
          </summary>
          <div className="px-3 pb-3">
            <PartnerPromo partnerId={v.partnerId} orgName={partnerName} visits={[v]} only={v} />
          </div>
        </details>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-3">
      <dt className="font-semibold text-ink sm:w-36 sm:shrink-0">{k}</dt>
      <dd className="text-slate">{v}</dd>
    </div>
  );
}

export function VisitReview({ id }: { id: string }) {
  const vq = useVisit(id);
  const p = useInquiry(vq.data?.partnerId ?? "");
  const state = vq.isError ? "error" : vq.data ? "ready" : "loading";
  const partnerName =
    p.inquiry?.kind === "partnership" ? p.inquiry.org || p.inquiry.name : "Community";
  return (
    <LoadGate list={{ state, authExpired: false, retry: () => void vq.refetch() }}>
      {vq.data && <Review v={vq.data} partnerName={partnerName} />}
    </LoadGate>
  );
}
