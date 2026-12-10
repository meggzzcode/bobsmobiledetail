import { lazy, Suspense, useState } from "react";
import { btn } from "@/components/site/btn";
import { formatLocalDateLong, formatTimeRange, usePublicVisit } from "@/features/scheduling";
import type { PublicVisit } from "@/shared/scheduling-types";
import {
  communityHref as communityPath,
  deadlinePassed,
  deadlineSentence,
  deadlineShort,
  formatDuration,
  formatMoney,
  isNotFound,
} from "./lib";
import {
  Body,
  CallBob,
  Facts,
  Hero,
  LoadingPanel,
  NextSteps,
  Note,
  Unavailable,
  VisitStatusPill,
} from "./parts";
import type { RequestSuccess } from "./RequestForm";
import type { ResultView } from "./ResultPanel";

const RequestForm = lazy(() => import("./RequestForm"));
const ResultPanel = lazy(() => import("./ResultPanel"));

export const NOT_GOING_AHEAD =
  "This proposed community visit will not be going ahead. You're welcome to request an individual detailing appointment or check the community page for future dates.";

export default function VisitPage({
  communityId,
  visitId,
}: {
  communityId: string;
  visitId: string;
}) {
  const q = usePublicVisit(communityId, visitId);
  const [done, setDone] = useState<ResultView | null>(null);

  if (q.isPending) return <LoadingPanel label="Loading visit" />;
  if (q.isError) {
    return isNotFound(q.error) ? (
      <Unavailable title="We couldn't find that visit.">
        <p>
          It may have been removed, or the link may be incomplete. You can check the community page
          for dates, or request a private detail.
        </p>
        <p>
          <a href={communityPath(communityId)} className={btn({ variant: "primary" })}>
            Community page
          </a>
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
  const { community, visit: v } = q.data;
  const home = communityPath(communityId);
  const live = v.status === "proposed" || v.status === "confirmed";
  const confirmed = v.status === "confirmed";
  const free = v.slots.filter((s) => s.available).length;

  const success = (s: RequestSuccess) =>
    setDone({
      ref: s.result.ref,
      status: s.result.status,
      token: s.result.statusToken,
      communityId,
      visitId: v.visitId,
      arrival: v.arrival,
      communityName: community.name,
      communityHref: home,
      localDate: v.localDate,
      startAt: s.slot.startAt,
      endAt: s.slot.endAt,
      serviceName: v.serviceName,
      priceCents: v.priceCents,
      durationMin: v.durationMin,
      deadlineAt: v.deadlineAt,
      contactPhone: community.contactPhone,
    });

  return (
    <>
      <Hero
        eyebrow={`${community.name} · Community visit`}
        title={formatLocalDateLong(v.localDate)}
      >
        <p className="text-lead text-slate">{formatTimeRange(v.startAt, v.endAt)}</p>
        {live && (
          <div className="mt-4">
            <VisitStatusPill status={confirmed ? "confirmed" : "proposed"} />
          </div>
        )}
      </Hero>
      <Body>
        {done ? (
          <Suspense fallback={<LoadingPanel label="Loading" />}>
            <ResultPanel r={done} />
          </Suspense>
        ) : live ? (
          <LiveVisit
            v={v}
            communityId={communityId}
            quoteRef={community.quoteRef}
            communityName={community.name}
            phone={community.contactPhone}
            free={free}
            confirmed={confirmed}
            onSuccess={success}
          />
        ) : (
          <ClosedVisit v={v} home={home} quoteRef={community.quoteRef} />
        )}
      </Body>
    </>
  );
}

function VisitDetails({ v, communityName }: { v: PublicVisit; communityName: string }) {
  return (
    <div className="rounded-md border border-line-light bg-white p-5 sm:p-6">
      <Facts
        items={[
          ["Community", communityName],
          ["Date", formatLocalDateLong(v.localDate)],
          ["Visit window", formatTimeRange(v.startAt, v.endAt)],
          ["Price", `${formatMoney(v.priceCents)} per vehicle`],
          ["Estimated duration", `About ${formatDuration(v.durationMin)}`],
          ...(v.arrival ? ([["Where to park", v.arrival]] as [string, string][]) : []),
        ]}
      />
      <h2 className="mt-6 font-display text-[1.65rem] leading-none font-bold text-ink">
        {v.serviceName}
      </h2>
      {v.serviceDescription && <p className="mt-2 text-slate">{v.serviceDescription}</p>}
      {v.suitability && (
        <p className="mt-3 text-slate">
          <span className="font-semibold text-ink">Suitability: </span>
          {v.suitability}
        </p>
      )}
    </div>
  );
}

function LiveVisit({
  v,
  communityId,
  quoteRef,
  communityName,
  phone,
  free,
  confirmed,
  onSuccess,
}: {
  v: PublicVisit;
  communityId: string;
  quoteRef?: string | null | undefined;
  communityName: string;
  phone: string;
  free: number;
  confirmed: boolean;
  onSuccess: (s: RequestSuccess) => void;
}) {
  // Once a resident's chosen time is taken, the form (with what they typed) must stay on screen even if that was
  // the last time: a bare "all booked" page would throw their details away.
  const [lostSlot, setLostSlot] = useState(false);
  return (
    <div className="space-y-8">
      <div>
        <p className="text-lg text-ink" data-testid="visit-lead">
          {confirmed
            ? "This visit is going ahead. Choose a time that works for you."
            : "Choose a time that works for you. This visit is proposed, so your appointment is provisional."}
        </p>
        <p className="mt-2 text-slate" data-testid="visit-deadline">
          {confirmed
            ? `Your appointment is confirmed as soon as you book. Book by ${deadlineShort(v.deadlineAt)}.`
            : `${deadlineSentence(v.deadlineAt)} Your time is confirmed once the visit goes ahead.`}
        </p>
      </div>
      <VisitDetails v={v} communityName={communityName} />
      {lostSlot ? (
        <Suspense fallback={<LoadingPanel label="Loading request form" />}>
          <RequestForm
            communityId={communityId}
            quoteRef={quoteRef}
            visit={v}
            phone={phone}
            onSuccess={onSuccess}
            onSlotTaken={() => setLostSlot(true)}
          />
        </Suspense>
      ) : free === 0 ? (
        <Note role="status">
          <p className="font-semibold">
            {confirmed && deadlinePassed(v.deadlineAt)
              ? "Booking for this visit has closed."
              : confirmed
                ? "All appointment times for this visit are booked."
                : "All appointment times for this visit have been requested."}
          </p>
          <p className="mt-1 text-slate">
            You're welcome to request an individual detailing appointment, or check the community
            page for future dates.
          </p>
          <NextSteps
            communityHref={communityPath(communityId)}
            attribution={quoteRef ?? undefined}
          />
        </Note>
      ) : !v.bookingOpen ? (
        <Note role="status">
          <p className="font-semibold">Online requests are not open yet.</p>
          <p className="mt-1 text-slate">Please check back soon, or call Bob with any questions.</p>
          <p className="mt-3">
            <CallBob phone={phone} />
          </p>
        </Note>
      ) : (
        <Suspense fallback={<LoadingPanel label="Loading request form" />}>
          <RequestForm
            communityId={communityId}
            quoteRef={quoteRef}
            visit={v}
            phone={phone}
            onSuccess={onSuccess}
            onSlotTaken={() => setLostSlot(true)}
          />
        </Suspense>
      )}
    </div>
  );
}

function ClosedVisit({
  v,
  home,
  quoteRef,
}: {
  v: PublicVisit;
  home: string;
  quoteRef?: string | null | undefined;
}) {
  const completed = v.status === "completed";
  return (
    <div className="space-y-6" data-testid={`visit-${v.status}`}>
      <Note role="status">
        <p className="text-lg font-semibold">
          {completed
            ? "This community visit has taken place."
            : v.status === "canceled"
              ? "This community visit has been canceled."
              : "This visit is no longer taking requests."}
        </p>
        <p className="mt-2 text-slate">
          {completed
            ? "You're welcome to check the community page for future dates, or request an individual detailing appointment."
            : v.status === "canceled"
              ? NOT_GOING_AHEAD.replace("proposed community visit", "community visit")
              : NOT_GOING_AHEAD}
        </p>
      </Note>
      <NextSteps communityHref={home} attribution={quoteRef ?? undefined} />
    </div>
  );
}
