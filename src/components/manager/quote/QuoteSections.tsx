import type { ReactNode } from "react";
import { CalendarPlus, FileText, Mail, MessageSquare, Phone } from "lucide-react";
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

/**
 * The quote request, top to bottom, in the order the owner decides things:
 * A customer, B vehicle and location, C requested service, D concerns, E price as the customer saw it,
 * F additional interests, G appointment preference, H contact, I main actions. A section with nothing in
 * it is not rendered.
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
  onPrepare,
  onArrange,
  children,
}: {
  i: QuoteInquiry;
  quote: OwnerQuoteDto | null | undefined;
  onPrepare: () => void;
  onArrange: () => void;
  /** Rendered inside I (below the buttons): upcoming appointments. */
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
  const btnCls = (preferred: boolean) =>
    `flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-2 text-center text-sm font-semibold ${preferred ? "bg-ink text-white hover:bg-surface" : "border-2 border-ink bg-white text-ink hover:bg-stone"}`;
  const quoted =
    quote?.status === "communicated"
      ? `Quote provided: ${money(quote.finalCents)}`
      : quote
        ? `Draft quote${quote.finalCents !== null ? `: ${money(quote.finalCents)}` : ""}`
        : "";

  return (
    <div className="space-y-4" data-testid="quote-sections">
      {/* A. customer */}
      <header data-testid="qd-customer">
        <div className="flex flex-wrap items-center gap-2">
          <KindTag kind="quote" />
          <OriginChip i={i} />
          <StatusBadge status={i.status} />
        </div>
        <h1 className="mt-2 font-display text-[2.1rem] font-bold leading-none text-ink">
          {i.name || i.org || "Unnamed record"}
        </h1>
        <p className="mt-2 text-sm text-muted-ink">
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
              ["Vehicle type", i.vehicle],
              ["Make and model", i.makeModel],
              ["City", i.city ?? (!i.zip ? i.location : "")],
              ["ZIP", i.zip],
            ]}
          />
        </Section>
      )}

      {/* C. requested service */}
      {(i.service || snap || i.extraIds?.length) && (
        <Section id="c" title="Requested service" testId="qd-service">
          <Rows
            rows={[
              ["Service", i.service || (snap && !snap.serviceId ? "Help me choose" : "")],
              [
                "Website estimate for the service",
                snap?.pricesShown
                  ? snap.serviceCents === null
                    ? TO_CONFIRM
                    : money(snap.serviceCents)
                  : "",
              ],
            ]}
          />
          {snap && snap.extras.length > 0 ? (
            <div>
              <p className="text-sm text-muted-ink">Paid extras selected</p>
              <ul className="mt-0.5 space-y-0.5">
                {snap.extras.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3 text-ink">
                    <span>{e.name}</span>
                    <span className="shrink-0 font-semibold">
                      {snap.pricesShown ? (e.cents === null ? TO_CONFIRM : money(e.cents)) : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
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

      {/* E. price breakdown as the customer saw it */}
      {price && (
        <Section id="e" title="Price the customer saw" testId="qd-price">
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
            Exactly what the website showed on {formatWhen(snap!.at)}. It is never recalculated, so
            later price or name changes do not alter it.
            {price.lines.length && price.note ? ` ${price.note}` : ""}
          </p>
        </Section>
      )}

      {/* F. additional interests */}
      {also.length > 0 && (
        <Section id="f" title="Also interested in" testId="qd-also">
          <ul className="space-y-0.5 text-ink">
            {also.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Section>
      )}

      {/* G. appointment preference */}
      {hasPreference && (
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

      {/* H. communication */}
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
                Text customer
              </ContactAction>
            )}
            {i.phone && (
              <ContactAction
                kind="call"
                target={{ name: who, value: i.phone }}
                className={btnCls(pref === "call")}
              >
                <Phone className="size-5 text-teal" aria-hidden="true" />
                Call customer
              </ContactAction>
            )}
            {hasEmail(i) && (
              <ContactAction
                kind="email"
                target={{ name: who, value: i.email }}
                className={btnCls(pref === "email")}
              >
                <Mail className="size-5 text-teal" aria-hidden="true" />
                Email customer
              </ContactAction>
            )}
          </div>
        </Section>
      )}

      {/* I. main actions */}
      <section aria-label="Next steps" data-testid="qd-actions" className="space-y-3">
        {quoted && (
          <p className="text-sm font-semibold text-ink" data-testid="quote-state">
            {quoted}
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            data-testid="prepare-quote-open"
            onClick={onPrepare}
            className={btn({ variant: "primary", size: "lg", className: "w-full" })}
          >
            <FileText className="size-5" aria-hidden="true" />
            {quote ? "Open quote" : "Prepare quote"}
          </button>
          <button
            type="button"
            data-testid="arrange-appointment"
            onClick={onArrange}
            className={btn({ variant: "outlineLight", size: "lg", className: "w-full" })}
          >
            <CalendarPlus className="size-5" aria-hidden="true" /> Arrange appointment
          </button>
        </div>
        {!quote && <p className="text-xs text-muted-ink">{quoteStateLabel(null)}.</p>}
        {children}
      </section>
    </div>
  );
}
