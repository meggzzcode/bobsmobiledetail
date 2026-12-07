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
import { KindTag, OriginChip, StatusBadge, formatWhen } from "@/components/manager/ui";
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
 * The customer record, top to bottom, organised around what Bob does next: who and status, vehicle, requested
 * service with the website estimate, concerns, appointment preference, contact (preferred method first), then
 * the next steps for THIS status (one principal action), then supporting records (appointments, completed
 * service, follow-up, referral, notes, history) and the full price breakdown. A section with nothing in it is
 * not rendered.
 */

function Section({
  id,
  title,
  children,
  testId,
}: {
  id: string;
  title: string;
  children: ReactNode;
  testId: string;
}) {
  return (
    <section
      aria-labelledby={`qd-${id}`}
      data-testid={testId}
      className="space-y-2 rounded-lg border border-line-light bg-white p-4"
    >
      <h2 id={`qd-${id}`} className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
        {title}
      </h2>
      {children}
    </section>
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
  children,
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
  /** Rendered below the actions: appointments, completed service, follow-up, notes... */
  children?: ReactNode;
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

  return (
    <div className="space-y-4" data-testid="quote-sections">
      {/* A. who and where it stands */}
      <header data-testid="qd-customer">
        <div className="flex flex-wrap items-center gap-2">
          <KindTag kind="quote" />
          <OriginChip i={i} />
        </div>
        <h1 className="mt-2 font-display text-[2.1rem] font-bold leading-none text-ink">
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
        <p className="mt-1 text-sm text-muted-ink">
          Reference <span className="font-semibold text-ink">{i.id}</span> ·{" "}
          {i.addedBy === "manual" ? "Added by you" : "Received"} {formatWhen(i.receivedAt)}
          {i.origin === "website-demo" && " · sent from the website demo with fictional details"}
        </p>
        {leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "") && (
          <p className="mt-1 text-sm text-muted-ink" data-testid="qd-lead-source">
            Lead source:{" "}
            <span className="font-semibold text-ink">
              {leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? "")}
            </span>
          </p>
        )}
      </header>

      {/* B. vehicle and location */}
      {(i.vehicle || i.makeModel || city.length > 0 || i.location) && (
        <Section id="b" title="Vehicle and location" testId="qd-vehicle">
          <Rows
            rows={[
              ["Vehicle", [i.makeModel, i.vehicle].filter(Boolean).join(" · ")],
              ["City", [i.city ?? (!i.zip ? i.location : ""), i.zip].filter(Boolean).join(" ")],
            ]}
          />
        </Section>
      )}

      {/* C. requested service and the estimate the customer saw */}
      {(i.service || snap || i.extraIds?.length) && (
        <Section id="c" title="Requested service" testId="qd-service">
          <Rows
            rows={[
              ["Service", i.service || (snap && !snap.serviceId ? "Help me choose" : "")],
              [
                "Website estimate",
                snap?.pricesShown
                  ? snap.totalCents === null
                    ? TO_CONFIRM
                    : money(snap.totalCents)
                  : "",
              ],
            ]}
          />
          {snap && snap.extras.length > 0 ? (
            <p className="text-sm text-slate">
              Paid extras: {snap.extras.map((e) => e.name).join(", ")}
            </p>
          ) : i.extraIds?.length ? (
            <Rows rows={[["Paid extras selected", i.extraIds.join(", ")]]} />
          ) : null}
        </Section>
      )}

      {/* D. concerns */}
      {(concerns || conditionBits.length > 0 || i.notes) && (
        <Section id="d" title="Concerns" testId="qd-concerns">
          <Rows
            rows={[
              ["Concerns", concerns],
              ["Condition", conditionBits.join(" — ")],
              ["Notes", i.notes],
            ]}
          />
        </Section>
      )}

      {/* G. appointment preference (only a wish) */}
      {hasPreference && !finished && status !== "agreed" && (
        <Section id="g" title="Appointment preference" testId="qd-preference">
          <Rows
            rows={[
              ["Preferred date", i.preferredDate],
              ["Preferred time", i.preferredTime],
              ["Flexible on dates", i.flexibleDates ? "Yes" : ""],
            ]}
          />
          <p className="text-sm text-slate">
            This is what the customer would like, not an appointment. Nothing is booked until you
            and the customer agree.
          </p>
        </Section>
      )}

      {/* H. contact: preferred method first */}
      {(i.phone || hasEmail(i)) && (
        <Section id="h" title="Contact the customer" testId="qd-contact">
          <p className="text-ink" data-testid="contact-pref">
            {pref ? (
              <>
                Prefers: <strong>{CONTACT_LABEL[pref]}</strong>
              </>
            ) : (
              "No preferred contact method given."
            )}
          </p>
          <p className="text-sm text-muted-ink">
            {[i.phone, hasEmail(i) ? i.email : ""].filter(Boolean).map((v, n) => (
              <span key={v} className="break-all">
                {n > 0 && " · "}
                {v}
              </span>
            ))}
            {!hasEmail(i) && " · No email address given"}
          </p>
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
        </Section>
      )}

      {/* I. the next step for this status: one principal action, then the others */}
      <section aria-label="Next steps" data-testid="qd-actions" className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">{actions}</div>
        {!quote && !finished && <p className="text-xs text-muted-ink">{quoteStateLabel(null)}.</p>}
      </section>

      {children}

      {/* E, F. the full breakdown is supporting detail */}
      {(price || also.length > 0) && (
        <details className="rounded-lg border border-line-light bg-white" data-testid="qd-more">
          <summary className="flex min-h-12 cursor-pointer items-center px-4 py-2 font-semibold text-ink">
            Price breakdown and other details
          </summary>
          <div className="space-y-3 border-t border-line-light p-4">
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
            {also.length > 0 && (
              <div data-testid="qd-also">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-ink">
                  Also interested in
                </h2>
                <ul className="mt-1 space-y-0.5 text-ink">
                  {also.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
