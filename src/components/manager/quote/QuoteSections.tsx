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
import { OriginChip, StatusBadge, formatWhen } from "@/components/manager/ui";
import {
  CONTACT_LABEL,
  TO_CONFIRM,
  hasEmail,
  money,
  quoteStateLabel,
  snapshotLines,
} from "@/features/manager/quote-display";
import type { QuoteInquiry } from "@/features/manager/types";
import type { OwnerQuoteDto } from "@/shared/quote";
import type { Appointment } from "@/shared/scheduling-types";

/**
 * The customer record, top to bottom, organised around what Bob does next: name and status, ONE compact summary
 * (vehicle, where, service, website estimate, extras, concerns, timing, preferred contact, their notes), the
 * contact buttons (preferred method first), then the next steps for THIS status (one principal action). Supporting
 * records (appointments, completed service, history, follow-up, referral, notes) come after, and the full request
 * and website price are one tap away. A row with nothing in it is not rendered.
 */

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== "" && v !== null && v !== undefined && v !== false);
  if (!shown.length) return null;
  return (
    <dl className="divide-y divide-line-light">
      {shown.map(([l, v]) => (
        <div
          key={l}
          className="grid gap-0.5 py-1.5 first:pt-0 last:pb-0 grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3"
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
  onPrepare,
  onArrange,
  onViewAppointment,
  onChangeStatus,
  onReopen,
  hasSchedule,
  children,
  footer,
}: {
  i: QuoteInquiry;
  quote: OwnerQuoteDto | null | undefined;
  /** This customer's confirmed upcoming private appointments (soonest first). */
  upcoming: Appointment[];
  onPrepare: () => void;
  onArrange: () => void;
  onViewAppointment: (a: Appointment) => void;
  onChangeStatus: () => void;
  /** Closed record: put it back to Contacted (asked for confirmation here first). */
  onReopen: () => void;
  /** Whether ANY confirmed appointment (private or a resident booking) is on the schedule for this customer. */
  hasSchedule: boolean;
  /** Rendered below the actions: appointments, completed service, follow-up, notes... */
  children?: ReactNode;
  /** Rendered last (record management). */
  footer?: ReactNode;
}) {
  const snap = i.pricing ?? null;
  const price = snap ? snapshotLines(snap) : null;
  const who = i.name || "customer";
  const city = [i.city, i.zip].filter(Boolean);
  const concerns = i.concerns?.length ? i.concerns.join(", ") : i.concern;
  const conditionBits = [i.conditionLabel, i.condition].filter(Boolean);
  const pref = i.contactPreference;
  const also = [
    i.additionalVehicle ? "Another vehicle" : "",
    i.recurring && i.addedBy !== "manual" ? "Regular maintenance" : "",
  ].filter(Boolean);
  const hasPreference = !!(i.preferredDate || i.preferredTime);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const btnCls = (preferred: boolean) =>
    `flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-2 text-center text-sm font-semibold ${preferred ? "bg-ink text-white hover:bg-surface" : "border-2 border-ink bg-white text-ink hover:bg-stone"}`;
  const quoted =
    quote?.status === "communicated"
      ? `Quote provided: ${money(quote.finalCents)}`
      : quote
        ? `Draft quote${quote.finalCents !== null ? `: ${money(quote.finalCents)}` : ""}`
        : "";
  const status = i.status;
  const finished = status === "completed" || status === "closed";
  const primary = "h-auto min-h-14 w-full whitespace-normal py-2 text-center";
  const next = upcoming[0];

  // Which actions this record needs now. Exactly one is the principal action.
  const quoteButton = (principal: boolean) => (
    <button
      type="button"
      data-testid="prepare-quote-open"
      onClick={onPrepare}
      className={btn({
        variant: principal ? "primary" : "outlineLight",
        size: "lg",
        className: primary,
      })}
    >
      <FileText className="size-5" aria-hidden="true" />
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
        size: "lg",
        className: primary,
      })}
    >
      <CalendarPlus className="size-5" aria-hidden="true" /> {label}
    </button>
  );
  const viewAppointment = (
    <button
      type="button"
      data-testid="view-appointment"
      onClick={() => next && onViewAppointment(next)}
      className={btn({ variant: "primary", size: "lg", className: primary })}
    >
      <CalendarCheck className="size-5" aria-hidden="true" /> View appointment
    </button>
  );

  let actions: ReactNode;
  if (status === "closed") {
    actions = confirmReopen ? (
      <div className="space-y-3 rounded-lg border-2 border-ink bg-white p-4">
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
      <button
        type="button"
        data-testid="reopen"
        onClick={() => setConfirmReopen(true)}
        className={btn({ variant: "outlineLight", size: "lg", className: primary })}
      >
        <RotateCcw className="size-5" aria-hidden="true" /> Reopen this inquiry
      </button>
    );
  } else if (status === "completed") {
    actions = (
      <>
        {arrangeButton(true, "Arrange another appointment")}
        {quote && <div className="[&>button]:min-h-11">{quoteButton(false)}</div>}
      </>
    );
  } else if (status === "agreed") {
    actions = (
      <>
        {next ? viewAppointment : arrangeButton(true)}
        {next && arrangeButton(false, "Arrange another appointment")}
        {quote && quoteButton(false)}
      </>
    );
  } else {
    // new, contacted, quoted: the quote comes first; the appointment can be arranged straight away.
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
  const estimate = snap?.pricesShown
    ? snap.totalCents === null
      ? TO_CONFIRM
      : money(snap.totalCents)
    : "";
  const extras =
    snap && snap.extras.length > 0
      ? snap.extras.map((e) => e.name).join(", ")
      : i.extraIds?.length
        ? i.extraIds.join(", ")
        : "";
  const service = i.service || (snap && !snap.serviceId ? "Help me choose" : "");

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
          {estimate && (
            <span className="block text-sm text-slate" data-testid="qd-row-estimate">
              Website estimate{" "}
              <strong className={price?.totalUnknown ? "text-pink-deep" : "text-ink"}>
                {estimate}
              </strong>
            </span>
          )}
        </>
      ),
    ],
    ["extras", "Extras", extras],
    ["concerns", "Concerns", concerns],
    ["timing", "Timing", !finished && status !== "agreed" ? timing : ""],
    [
      "notes",
      "Their notes",
      noteText && (
        <span data-testid="qd-notes-text" className="line-clamp-2 whitespace-pre-line">
          {noteText}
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
    ["Lead source", leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "")],
    ["Also interested in", also.join(", ")],
  ];
  const hasFull = fullRows.some(([, v]) => !!v) || !!price;

  return (
    <div className="space-y-4" data-testid="quote-sections">
      {/* A. who and where it stands */}
      <header data-testid="qd-customer">
        <h1 className="font-display text-[2.1rem] font-bold leading-none text-ink">
          {i.name || i.org || "Unnamed record"}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge status={status} />
          {quoted && !finished && (
            <span className="text-sm font-semibold text-ink" data-testid="quote-state">
              {quoted}
            </span>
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
            className="mt-2 rounded-md border-l-4 border-pink-deep bg-white px-3 py-2 text-sm text-ink"
          >
            There is no appointment on your schedule for this customer. Arrange one, or change the
            status.
          </p>
        )}
        <p className="mt-1.5 text-sm text-muted-ink">
          <OriginChip i={i} /> <span className="font-semibold text-ink">{i.id}</span> ·{" "}
          {i.addedBy === "manual" ? "Added by you" : "Received"} {formatWhen(i.receivedAt)}
          {i.origin === "website-demo" && " · sent from the website demo with fictional details"}
        </p>
      </header>

      {/* B. the whole working picture in one compact card */}
      {shown.length > 0 && (
        <section
          aria-label="Request summary"
          data-testid="qd-summary"
          className="rounded-lg border border-line-light bg-white px-4 py-2"
        >
          <dl className="divide-y divide-line-light">
            {shown.map(([key, label, v]) => (
              <div
                key={key}
                data-testid={`qd-row-${key}`}
                className="grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-3 py-1.5"
              >
                <dt className="pt-0.5 text-sm text-muted-ink">{label}</dt>
                <dd className="min-w-0 break-words leading-snug text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* C. contact: preferred method first */}
      {(i.phone || hasEmail(i)) && (
        <section aria-label="Contact the customer" data-testid="qd-contact" className="space-y-1.5">
          <div className={`grid gap-2 ${i.phone && hasEmail(i) ? "grid-cols-3" : "grid-cols-2"}`}>
            {i.phone && (
              <ContactAction
                kind="text"
                target={{ name: who, value: i.phone }}
                className={btnCls(pref === "text")}
              >
                <MessageSquare className="size-5 text-teal" aria-hidden="true" />
                Text
              </ContactAction>
            )}
            {i.phone && (
              <ContactAction
                kind="call"
                target={{ name: who, value: i.phone }}
                className={btnCls(pref === "call")}
              >
                <Phone className="size-5 text-teal" aria-hidden="true" />
                Call
              </ContactAction>
            )}
            {hasEmail(i) && (
              <ContactAction
                kind="email"
                target={{ name: who, value: i.email }}
                className={btnCls(pref === "email")}
              >
                <Mail className="size-5 text-teal" aria-hidden="true" />
                Email
              </ContactAction>
            )}
          </div>
          <p className="text-sm text-muted-ink" data-testid="contact-pref">
            {pref ? (
              <>
                <strong className="text-ink">
                  Prefers {CONTACT_LABEL[pref].toLowerCase()}.
                </strong>{" "}
              </>
            ) : (
              "No preferred method given. "
            )}
            {[i.phone, hasEmail(i) ? i.email : ""].filter(Boolean).map((v, n) => (
              <span key={v} className="break-all">
                {n > 0 && " · "}
                {v}
              </span>
            ))}
            {!hasEmail(i) && " · No email address given"}
          </p>
        </section>
      )}

      {/* D. the next step for this status: one principal action, then the others */}
      <section aria-label="Next steps" data-testid="qd-actions" className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">{actions}</div>
        {!quote && !finished && <p className="text-xs text-muted-ink">{quoteStateLabel(null)}.</p>}
      </section>

      {children}

      {/* E. the full request and the price the customer saw: supporting detail, one tap away */}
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
                      <span>Estimate shown</span>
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
      {footer}
    </div>
  );
}
