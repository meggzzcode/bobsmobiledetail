import { useEffect, useRef } from "react";
import { CircleCheck, Clock } from "lucide-react";
import type { AppointmentStatus, ResidentStatusView } from "@/shared/scheduling-types";
import { provisionalLead, statusHref } from "./lib";
import { AppointmentCard, ContactLine, KeepDetails, PrivateLinkCard } from "./appointment";

export interface ResultView {
  ref: string;
  status: AppointmentStatus;
  token: string;
  communityId: string;
  communityName: string;
  communityHref: string;
  visitId: string;
  localDate: string;
  startAt: string;
  endAt: string;
  serviceName: string;
  priceCents: number;
  durationMin: number;
  deadlineAt: string;
  contactPhone: string;
  /** Public parking / arrival instructions the owner configured for the visit ("" when none). */
  arrival: string;
}

/**
 * Shown only after the request is durably stored. Says "received" for a request and "confirmed" only when
 * the returned status is confirmed. A confirmed booking shows everything the resident needs straight away
 * (time, price, parking, contact, copy / save / calendar); a provisional one shows its decision date and the
 * private status link, which is the only way to see the outcome (the reference alone grants no access).
 */
export default function ResultPanel({ r }: { r: ResultView }) {
  const head = useRef<HTMLHeadingElement>(null);
  const confirmed = r.status === "confirmed";
  const link = statusHref(r.token, typeof window === "undefined" ? "" : window.location.origin);
  const s: ResidentStatusView = {
    ref: r.ref,
    status: r.status,
    visitStatus: confirmed ? "confirmed" : "proposed",
    communityName: r.communityName,
    localDate: r.localDate,
    startAt: r.startAt,
    endAt: r.endAt,
    durationMin: r.durationMin,
    serviceName: r.serviceName,
    priceCents: r.priceCents,
    deadlineAt: r.deadlineAt,
    arrival: r.arrival,
    contactPhone: r.contactPhone,
    communityId: r.communityId,
    visitId: r.visitId,
  };

  useEffect(() => {
    head.current?.scrollIntoView?.({ block: "start" });
    head.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div data-testid="request-result" className="space-y-6">
      {confirmed ? (
        <div className="on-dark rounded-md bg-teal-deep p-6 text-white sm:p-8">
          <p className="eyebrow flex items-center gap-2 text-white">
            <CircleCheck className="size-5" aria-hidden="true" />
            Confirmed
          </p>
          <h2
            ref={head}
            tabIndex={-1}
            className="h-section mt-3 text-white outline-none"
            data-testid="result-heading"
          >
            Your appointment is confirmed.
          </h2>
          <p className="mt-3 text-lg text-white">
            This visit is going ahead, and your time is reserved.
          </p>
          <p className="mt-4 text-sm text-white">
            Reference{" "}
            <span className="font-display text-2xl font-bold text-white" data-testid="result-ref">
              {r.ref}
            </span>
          </p>
        </div>
      ) : (
        <div className="rounded-md border-2 border-dashed border-ink bg-white p-6 text-ink sm:p-8">
          <p className="eyebrow flex items-center gap-2 text-ink">
            <Clock className="size-5" aria-hidden="true" />
            Not confirmed yet
          </p>
          <h2
            ref={head}
            tabIndex={-1}
            className="h-section mt-3 text-ink outline-none"
            data-testid="result-heading"
          >
            Your request is received.
          </h2>
          <p className="mt-3 text-lg text-slate">{provisionalLead(r.deadlineAt)}</p>
          <p className="mt-4 text-sm text-muted-ink">
            Reference{" "}
            <span className="font-display text-2xl font-bold text-ink" data-testid="result-ref">
              {r.ref}
            </span>
          </p>
        </div>
      )}

      <AppointmentCard s={s} confirmed={confirmed} />
      {confirmed && <KeepDetails s={s} />}
      <PrivateLinkCard link={link} confirmed={confirmed} showOpen />

      <div className="space-y-2">
        <ContactLine s={s} confirmed={confirmed} />
        <a
          href={r.communityHref}
          className="inline-flex min-h-11 items-center font-semibold text-teal-deep underline underline-offset-4"
        >
          Back to the community page
        </a>
      </div>
    </div>
  );
}
