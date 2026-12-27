import { useState, type ReactNode } from "react";
import {
  CalendarCheck,
  CalendarPlus,
  FileText,
  ListChecks,
  Mail,
  MessageSquare,
  Phone,
  RotateCcw,
} from "lucide-react";
import { leadSourceText } from "@/shared/csv";
import { ContactAction } from "@/components/site/contact";
import { btn } from "@/components/site/btn";
import { StatusBadge, formatWhen } from "@/components/manager/ui";
import {
  CONTACT_LABEL,
  estimateSentence,
  hasEmail,
  money,
  snapshotLines,
  travelInEstimate,
  travelStatusText,
} from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import type { OwnerQuoteDto } from "@/shared/quote";
import type { Appointment } from "@/shared/scheduling-types";

/**
 * The customer record, top to bottom, organised around what Bob does next: back + reference, name and status,
 * ONE compact summary (vehicle and where, service with the website estimate and travel status, extras,
 * concerns, timing, their notes, how they like to be contacted), then ONE action bar (contact buttons with the
 * preferred method first, and the principal action for THIS status). The bar sits directly after the summary
 * and, on a short phone, stays just above the bottom navigation until the page reaches its natural place, so
 * the principal contact and "Prepare quote" are reachable even for a long request. Supporting records (full
 * request, history, notes and follow-up, appointments) follow. A row with nothing in it is not rendered.
 */

/** Says in words which way the customer asked to be reached (a bare check icon reads as "done"). */
function PreferredTag() {
  return (
    <span
      data-testid="preferred-tag"
      className="rounded-full bg-white/20 px-1.5 py-px text-[0.7rem] font-semibold tracking-wide uppercase ring-1 ring-current/40"
    >
      Preferred
    </span>
  );
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false);
  if (!shown.length) return null;
  return (
    <dl className="divide-y divide-line-light">
      {shown.map(([l, v]) => (
        <div
          key={l}
          className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 py-1.5 first:pt-0 last:pb-0"
        >
          <dt className="text-sm text-muted-ink">{l}</dt>
          <dd className="min-w-0 break-words text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function QuoteSections({
  i,
  quote,
  upcoming,
  back,
  onPrepare,
  onArrange,
  onViewAppointment,
  onChangeStatus,
  onRecordGiven,
  onReopen,
  hasSchedule,
  children,
  footer,
}: {
  i: QuoteInquiry;
  quote: OwnerQuoteDto | null | undefined;
  /** This customer's confirmed upcoming private appointments (soonest first). */
  upcoming: Appointment[];
  /** The "All inquiries" link; shown on the same row as the reference. */
  back: ReactNode;
  onPrepare: () => void;
  onArrange: () => void;
  onViewAppointment: (a: Appointment) => void;
  onChangeStatus: () => void;
  /** Quote provided without a recorded price: ask for the price that was given. */
  onRecordGiven: () => void;
  /** Closed record: put it back to Contacted (asked for confirmation here first). */
  onReopen: () => void;
  /** Whether ANY confirmed appointment (private or a resident booking) is on the schedule for this customer. */
  hasSchedule: boolean;
  /** Rendered after the full request: history, notes and follow-up, appointments... */
  children?: ReactNode;
  /** Rendered last (record management). */
  footer?: ReactNode;
}) {
  const snap = i.pricing ?? null;
  const price = snap ? snapshotLines(snap) : null;
  const who = i.name || "customer";
  const concerns = i.concerns?.length ? i.concerns.join(", ") : i.concern;
  const conditionBits = [i.conditionLabel, i.condition].filter(Boolean);
  const pref = i.contactPreference;
  const also = [
    i.additionalVehicle ? "Another vehicle" : "",
    i.recurring && i.addedBy !== "manual" ? "Regular maintenance" : "",
  ].filter(Boolean);
  const hasPreference = !!(i.preferredDate || i.preferredTime);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const status = i.status;
  const finished = status === "completed" || status === "closed";
  // A quote state is only ever stated from the saved quote, never from the status label alone.
  const quoted =
    quote?.status === "communicated"
      ? `Quote provided: ${money(quote.finalCents)}`
      : quote
        ? `Draft quote${quote.finalCents !== null ? `: ${money(quote.finalCents)}` : ""}`
        : "";
  const priceMissing = status === "quoted" && !quote;
  const primary = "h-auto min-h-12 w-full whitespace-normal px-3 py-2 text-center";
  const next = upcoming[0];
  const contactCls = (preferred: boolean) =>
    `flex min-h-11 flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg px-2 py-1 text-center text-sm font-semibold ${preferred ? "bg-ink text-white hover:bg-surface" : "border-2 border-ink bg-white text-ink hover:bg-stone"}`;

  // Which actions this record needs now. Exactly one is the principal action.
  const quoteButton = (principal: boolean) => (
    <button
      type="button"
      data-testid="prepare-quote-open"
      onClick={onPrepare}
      className={btn({
        variant: principal ? "primary" : "outlineLight",
        size: "md",
        className: primary,
      })}
    >
      <FileText className="size-5 shrink-0" aria-hidden="true" />
      {quote ? (status === "quoted" ? "Review quote" : "Open quote") : "Prepare quote"}
    </button>
  );
  const arrangeButton = (principal: boolean, label = "Arrange appointment") => (
    <button
      type="button"
      data-testid="arrange-appointment"
      onClick={onArrange}
      className={btn({
        variant: principal ? "primary" : "outlineLight",
        size: "md",
        className: primary,
      })}
    >
      <CalendarPlus className="size-5 shrink-0" aria-hidden="true" /> {label}
    </button>
  );
  const viewAppointment = (
    <button
      type="button"
      data-testid="view-appointment"
      onClick={() => next && onViewAppointment(next)}
      className={btn({ variant: "primary", size: "md", className: primary })}
    >
      <CalendarCheck className="size-5 shrink-0" aria-hidden="true" /> Open appointment
    </button>
  );

  let actions: ReactNode;
  if (status === "closed") {
    actions = confirmReopen ? (
      <div className="col-span-2 space-y-3 rounded-lg border-2 border-ink bg-white p-4">
        <p className="font-semibold text-ink">
          Reopen this inquiry? It goes back to Contacted and shows in your lists again.
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            data-testid="reopen-confirm"
            className={btn({ variant: "primary", size: "lg", className: "flex-1" })}
            onClick={() => {
              setConfirmReopen(false);
              onReopen();
            }}
          >
            Yes, reopen
          </button>
          <button
            type="button"
            className="min-h-12 flex-1 rounded-md border border-input px-4 font-semibold text-ink"
            onClick={() => setConfirmReopen(false)}
          >
            Keep closed
          </button>
        </div>
      </div>
    ) : (
      <div className="col-span-2">
        <button
          type="button"
          data-testid="reopen"
          onClick={() => setConfirmReopen(true)}
          className={btn({ variant: "outlineLight", size: "md", className: primary })}
        >
          <RotateCcw className="size-5" aria-hidden="true" /> Reopen this inquiry
        </button>
      </div>
    );
  } else if (status === "completed") {
    actions = (
      <>
        {arrangeButton(true, "Arrange another appointment")}
        {quote && quoteButton(false)}
      </>
    );
  } else if (status === "agreed" || next) {
    // A confirmed appointment on the schedule is the thing to open, whatever the status label still says.
    actions = (
      <>
        {next ? viewAppointment : arrangeButton(true)}
        {next && arrangeButton(false, "Arrange another appointment")}
        {quote && quoteButton(false)}
      </>
    );
  } else if (status === "quoted") {
    // The price has been given: the next step is the appointment (or a follow-up, in the notes below).
    actions = (
      <>
        {arrangeButton(true)}
        {quoteButton(false)}
      </>
    );
  } else {
    // new, contacted: the price comes first; the appointment can be arranged straight away.
    actions = (
      <>
        {quoteButton(true)}
        {arrangeButton(false)}
      </>
    );
  }

  const noSchedule = status === "agreed" && !hasSchedule;
  const noteText = (i.notes ?? "").trim();
  const timing = [i.preferredDate, i.preferredTime, i.flexibleDates ? "flexible on dates" : ""]
    .filter(Boolean)
    .join(", ");
  const where = [i.city ?? (!i.zip ? i.location : ""), i.zip].filter(Boolean).join(" ");
  const estimate = estimateSentence(snap);
  // A priced travel fee is already said inside the estimate ("includes $25.00 travel"); only the other states add a phrase.
  const travel = travelInEstimate(snap) ? "" : travelStatusText(snap);
  const extras =
    snap && snap.extras.length > 0
      ? snap.extras.map((e) => e.name).join(", ")
      : i.extraIds?.length
        ? i.extraIds.join(", ")
        : "";
  const service = i.service || (snap && !snap.serviceId ? "Help me choose" : "");
  const timingShown = !finished && status !== "agreed" ? timing : "";

  // Long values are cut to one line (two for their notes) until the owner asks for everything.
  const LONG = 34;
  const canExpand = extras.length > LONG || concerns.length > LONG || noteText.length > LONG;
  const clamp = (n: 1 | 2) => (expanded ? "" : n === 1 ? "line-clamp-1" : "line-clamp-2");

  // The compact top summary: what Bob needs to answer this customer, one line each, nothing empty.
  const summary: [string, string, ReactNode][] = [
    [
      "vehicle",
      "Vehicle",
      (i.makeModel || i.vehicle || where) && (
        <>
          {[i.makeModel, i.vehicle].filter(Boolean).join(" · ")}
          {where && (
            <span className="block text-sm text-slate" data-testid="qd-row-where">
              {where}
            </span>
          )}
        </>
      ),
    ],
    [
      "service",
      "Service",
      (service || estimate) && (
        <>
          {service}
          {(estimate || travel) && (
            <span className="block text-sm text-slate" data-testid="qd-row-estimate">
              <strong className={price?.totalUnknown ? "text-pink-deep" : "text-ink"}>
                {estimate}
              </strong>
              {estimate && travel && " · "}
              {travel}
            </span>
          )}
        </>
      ),
    ],
    ["extras", "Extras", extras && <span className={clamp(1)}>{extras}</span>],
    ["concerns", "Concerns", concerns && <span className={clamp(1)}>{concerns}</span>],
    // Timing is what Bob needs when replying: it wraps over as many lines as it needs, never clipped.
    ["timing", "Timing", timingShown && <span data-testid="qd-timing">{timingShown}</span>],
    [
      "notes",
      "Their notes",
      noteText && (
        <span data-testid="qd-notes-text" className={`${clamp(2)} whitespace-pre-line`}>
          {noteText}
        </span>
      ),
    ],
    [
      "contact",
      "Contact",
      (i.phone || hasEmail(i)) && (
        <span data-testid="contact-pref" className="block text-sm">
          {pref ? (
            <strong className="text-ink">Prefers {CONTACT_LABEL[pref].toLowerCase()}. </strong>
          ) : (
            <span className="text-slate">No preferred method given. </span>
          )}
          <span className="block text-slate">
            {i.phone && (
              <span data-testid="contact-phone" className="whitespace-nowrap">
                {i.phone}
              </span>
            )}
            {hasEmail(i) && (
              <span data-testid="contact-email" className="block [overflow-wrap:anywhere]">
                {i.email}
              </span>
            )}
            {!hasEmail(i) && " · No email address given"}
          </span>
        </span>
      ),
    ],
  ];
  const shown = summary.filter(
    ([, , v]) => v !== "" && v !== null && v !== undefined && v !== false,
  );
  // The full request: the parts the summary leaves out, kept one tap away.
  const fullRows: [string, ReactNode][] = [
    ["Vehicle condition", conditionBits.join(" — ")],
    ["Appointment preference", hasPreference && (finished || status === "agreed") ? timing : ""],
    ["Their notes", noteText.length > 160 ? noteText : ""],
    ["Source", i.addedBy === "manual" ? "Added by you" : "Website request"],
    ["Received", formatWhen(i.receivedAt)],
    ["Lead source", leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "")],
    ["Also interested in", also.join(", ")],
  ];
  const hasFull = fullRows.some(([, v]) => !!v) || !!price;

  return (
    <div className="space-y-3" data-testid="quote-sections">
      {/* A. back + reference, who and where it stands */}
      <header data-testid="qd-customer" className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          {back}
          <span className="shrink-0 text-sm text-muted-ink">
            Ref <span className="font-semibold text-ink">{i.id}</span>
          </span>
        </div>
        <h1 className="break-words font-display text-[1.9rem] font-bold leading-none text-ink">
          {i.name || i.org || "No name yet"}
        </h1>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
          <StatusBadge status={status} />
          {quoted && !finished && (
            <span className="text-sm font-semibold text-ink" data-testid="quote-state">
              {quoted}
            </span>
          )}
          {priceMissing && (
            <button
              type="button"
              data-testid="record-given-open"
              onClick={onRecordGiven}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              Price not recorded. Record the price you gave
            </button>
          )}
          <button
            type="button"
            data-testid="change-status"
            onClick={onChangeStatus}
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-md border border-input bg-white px-3 text-sm font-semibold text-ink"
          >
            <ListChecks className="size-4" aria-hidden="true" /> Change status
          </button>
        </div>
        {noSchedule && (
          <p
            data-testid="no-appointment"
            className="rounded-md border-l-4 border-pink-deep bg-white px-3 py-2 text-sm text-ink"
          >
            There is no appointment on your schedule for this customer. Arrange one, or change the
            status.
          </p>
        )}
        {i.origin === "website-demo" && (
          <p className="text-sm text-muted-ink">
            Sent from the website demo with fictional details.
          </p>
        )}
      </header>

      {/* B. the whole working picture in one compact card */}
      {shown.length > 0 && (
        <section
          aria-label="Request summary"
          data-testid="qd-summary"
          className="rounded-lg border border-line-light bg-white px-3.5 py-1.5"
        >
          <dl className="divide-y divide-line-light">
            {shown.map(([key, label, v]) => (
              <div
                key={key}
                data-testid={`qd-row-${key}`}
                className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 py-1.5"
              >
                <dt className="pt-0.5 text-sm text-muted-ink">{label}</dt>
                <dd className="min-w-0 break-words leading-snug text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {canExpand && (
            <button
              type="button"
              aria-expanded={expanded}
              data-testid="qd-expand"
              onClick={() => setExpanded((v) => !v)}
              className="-mb-0.5 inline-flex min-h-11 items-center text-sm font-semibold text-teal-deep underline underline-offset-4"
            >
              {expanded ? "Show less" : "Show the full text"}
            </button>
          )}
        </section>
      )}

      {/* C. contact + the next step for this status, together. On a short phone this bar stays above the
          bottom navigation until the page reaches its natural place. */}
      <div
        data-testid="qd-action-bar"
        className="sticky bottom-[calc(4.2rem+env(safe-area-inset-bottom))] z-10 -mx-4 space-y-2 border-t border-line-light bg-paper/95 px-4 py-2 backdrop-blur-sm lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0"
      >
        {(i.phone || hasEmail(i)) && (
          <section aria-label="Contact the customer" data-testid="qd-contact">
            <div className={`grid gap-2 ${i.phone && hasEmail(i) ? "grid-cols-3" : "grid-cols-2"}`}>
              {i.phone && (
                <ContactAction
                  kind="text"
                  target={{ name: who, value: i.phone }}
                  className={contactCls(pref === "text")}
                >
                  <MessageSquare className="size-4 text-teal-deep" aria-hidden="true" />
                  Text
                  {pref === "text" && <PreferredTag />}
                </ContactAction>
              )}
              {i.phone && (
                <ContactAction
                  kind="call"
                  target={{ name: who, value: i.phone }}
                  className={contactCls(pref === "call")}
                >
                  <Phone className="size-4 text-teal-deep" aria-hidden="true" />
                  Call
                  {pref === "call" && <PreferredTag />}
                </ContactAction>
              )}
              {hasEmail(i) && (
                <ContactAction
                  kind="email"
                  target={{ name: who, value: i.email }}
                  className={contactCls(pref === "email")}
                >
                  <Mail className="size-4 text-teal-deep" aria-hidden="true" />
                  Email
                  {pref === "email" && <PreferredTag />}
                </ContactAction>
              )}
            </div>
          </section>
        )}
        <section aria-label="Next steps" data-testid="qd-actions">
          <div className="grid grid-cols-2 gap-2">{actions}</div>
        </section>
      </div>

      {/* D. supporting detail, one tap away: the full request and the price the customer saw */}
      {hasFull && (
        <details className="rounded-lg border border-line-light bg-white" data-testid="qd-more">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-2 font-semibold text-ink">
            Full request and website price
          </summary>
          <div className="space-y-3 border-t border-line-light p-4">
            <Rows rows={fullRows} />
            {hasPreference && !finished && status !== "agreed" && (
              <p className="text-sm text-slate" data-testid="qd-preference">
                This is what the customer would like, not an appointment. Nothing is booked until
                you and the customer agree.
              </p>
            )}
            {price && (
              <div data-testid="qd-price" className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
                  Price the customer saw
                </h2>
                {price.lines.length > 0 ? (
                  <ul className="divide-y divide-line-light">
                    {price.lines.map((l) => (
                      <li key={l.key} className="flex justify-between gap-3 py-1.5 text-ink">
                        <span className="min-w-0 break-words">{l.label}</span>
                        <span
                          className={`shrink-0 font-semibold ${l.unknown ? "text-pink-deep" : ""}`}
                          data-unknown={l.unknown ? "true" : undefined}
                        >
                          {l.amount}
                        </span>
                      </li>
                    ))}
                    <li className="flex justify-between gap-3 pt-2 text-lg font-bold text-ink">
                      <span>{price.totalLabel}</span>
                      <span
                        data-testid="snapshot-total"
                        data-unknown={price.totalUnknown ? "true" : undefined}
                      >
                        {price.total}
                      </span>
                    </li>
                  </ul>
                ) : (
                  <p className="text-ink">{price.note}</p>
                )}
                <p className="text-xs text-muted-ink">
                  Exactly what the website showed on {formatWhen(snap!.at)}. It is never
                  recalculated, so later price or name changes do not alter it.
                  {price.lines.length && price.note ? ` ${price.note}` : ""}
                </p>
              </div>
            )}
          </div>
        </details>
      )}

      {children}
      {footer}
    </div>
  );
}
