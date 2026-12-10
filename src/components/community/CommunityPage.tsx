import { MapPin } from "lucide-react";
import { btn } from "@/components/site/btn";
import { formatLocalDateLong, formatTimeRange, usePublicCommunity } from "@/features/scheduling";
import type { PublicVisit } from "@/shared/scheduling-types";
import {
  deadlinePassed,
  deadlineShort,
  formatDuration,
  formatMoney,
  privateQuoteHref,
  visitHref,
  isNotFound,
} from "./lib";
import { Body, CallBob, Hero, LoadingPanel, Unavailable, VisitStatusPill } from "./parts";

export function VisitCard({ communityId, v }: { communityId: string; v: PublicVisit }) {
  const free = v.slots.filter((s) => s.available).length;
  const open = v.bookingOpen && free > 0 && (v.status === "proposed" || v.status === "confirmed");
  const status = v.status === "confirmed" ? "confirmed" : "proposed";
  const closedByDeadline = deadlinePassed(v.deadlineAt);
  const action = open ? (status === "confirmed" ? "Book a time" : "Request a time") : "View visit";
  const taken = status === "confirmed" ? "All times booked" : "All times requested";
  return (
    <article
      aria-labelledby={`visit-${v.visitId}`}
      className="rounded-md border border-line-light bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3
          id={`visit-${v.visitId}`}
          className="font-display text-[1.75rem] leading-tight font-bold text-ink"
        >
          {formatLocalDateLong(v.localDate)}
        </h3>
        <VisitStatusPill status={status} />
      </div>
      <p className="mt-1 text-lg text-slate">{formatTimeRange(v.startAt, v.endAt)}</p>
      <dl className="mt-4 grid gap-x-8 gap-y-3 text-[0.97rem] sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-ink">Service</dt>
          <dd className="font-semibold text-ink">{v.serviceName}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-ink">Price</dt>
          <dd className="font-semibold text-ink">
            {formatMoney(v.priceCents)} per vehicle · about {formatDuration(v.durationMin)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-ink">Availability</dt>
          <dd className="font-semibold text-ink">
            {free > 0
              ? `${free} of ${v.slots.length} times left`
              : closedByDeadline && status === "confirmed"
                ? "Booking closed"
                : taken}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-ink">
            {status === "confirmed" ? "Book by" : "Decision by"}
          </dt>
          <dd className="font-semibold text-ink">{deadlineShort(v.deadlineAt)}</dd>
        </div>
      </dl>
      <div className="mt-5">
        <a
          href={visitHref(communityId, v.visitId)}
          className={btn({ variant: open ? "primary" : "outlineLight" })}
          aria-label={`${action} on ${formatLocalDateLong(v.localDate)}`}
        >
          {action}
        </a>
      </div>
    </article>
  );
}

export default function CommunityPage({ communityId }: { communityId: string }) {
  const q = usePublicCommunity(communityId);
  if (q.isPending) return <LoadingPanel label="Loading community page" />;
  if (q.isError) {
    return isNotFound(q.error) ? (
      <Unavailable title="We couldn't find that community page.">
        <p>
          Check the link you were given, or ask your community office for the right one. You can
          always request a private detail, or call Bob.
        </p>
      </Unavailable>
    ) : (
      <Unavailable title="This page didn't load.">
        <p>Something went wrong on our end. Please check your connection and try again.</p>
        <p>
          <button type="button" className={btn({ variant: "primary" })} onClick={() => q.refetch()}>
            Try again
          </button>
        </p>
      </Unavailable>
    );
  }
  const c = q.data;
  return (
    <>
      <Hero eyebrow="Community detailing" title={c.name}>
        {c.workArea && (
          <p className="flex items-start gap-2 text-lead text-slate">
            <MapPin className="mt-1 size-5 shrink-0 text-teal-deep" aria-hidden="true" />
            <span>
              <span className="sr-only">Work area: </span>
              {c.workArea}
            </span>
          </p>
        )}
        <p className="mt-3 text-slate">
          Convenient mobile detailing, right here in your community.
          {c.visits.length > 0 && " Choose an upcoming visit and select a time that works for you."}
        </p>
      </Hero>
      <Body>
        {c.visits.length === 0 ? (
          <div
            data-testid="community-inactive"
            className="rounded-md border border-line-light bg-stone p-6 sm:p-8"
          >
            <h2 className="h-sub text-ink">
              Our next community detailing date will be posted here when available.
            </h2>
            <p className="mt-4 text-lg text-slate">
              Need your vehicle detailed sooner? Request a private detail.
            </p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <a
                href={privateQuoteHref(c.quoteRef ?? undefined)}
                className={btn({ variant: "primary" })}
              >
                Request a private detail
              </a>
              <CallBob phone={c.contactPhone} />
            </div>
          </div>
        ) : (
          <>
            <h2 className="h-section text-ink">Upcoming visits</h2>
            <p className="mt-2 text-muted-ink">In date order. Times shown are Georgia time.</p>
            <ul className="mt-4 space-y-1 text-slate" data-testid="visit-key">
              {c.visits.some((v) => v.status === "proposed") && (
                <li>
                  <strong className="text-ink">Proposed:</strong> a time you request is provisional
                  until Bob confirms the visit by its decision date.
                </li>
              )}
              {c.visits.some((v) => v.status === "confirmed") && (
                <li>
                  <strong className="text-ink">Confirmed:</strong> this visit is going ahead. Book a
                  time and your appointment is confirmed.
                </li>
              )}
            </ul>
            <ul className="mt-6 space-y-4">
              {c.visits.map((v) => (
                <li key={v.visitId}>
                  <VisitCard communityId={communityId} v={v} />
                </li>
              ))}
            </ul>
            <div className="mt-10 border-t border-line-light pt-6">
              <p className="text-slate">
                Need your vehicle detailed sooner, or something more thorough?{" "}
                <a
                  href={privateQuoteHref(c.quoteRef ?? undefined)}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                >
                  Request a private detail
                </a>{" "}
                or{" "}
                <CallBob
                  phone={c.contactPhone}
                  className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
                  label={c.contactPhone}
                />
                .
              </p>
            </div>
          </>
        )}
      </Body>
    </>
  );
}
