/**
 * Pure helpers that turn real visits and partnership records into what the Growth screens say.
 * Facts only: counts and amounts come from recorded appointments, never from projections.
 */
import { formatLocalDateLong, formatLocalDateShort } from "@/features/scheduling/format";
import type { PartnerStageId } from "@/shared/outbound";
import type { VisitWithAppointments } from "@/shared/scheduling-types";

const OCCUPYING = ["requested", "confirmed", "completed"] as const;

export const requestCount = (v: VisitWithAppointments): number =>
  v.appointments.filter((a) => (OCCUPYING as readonly string[]).includes(a.status)).length;

export const weekdayOf = (localDate: string): string =>
  formatLocalDateLong(localDate).split(",")[0] ?? "";

export type VisitBucket = "proposed" | "confirmed" | "previous";
export function bucketOf(v: VisitWithAppointments, now: Date = new Date()): VisitBucket {
  const iso = now.toISOString();
  if (v.status === "proposed" && iso < v.deadlineAt && v.endAt > iso) return "proposed";
  if (v.status === "confirmed" && v.endAt >= iso) return "confirmed";
  return "previous";
}

export function groupVisits(visits: VisitWithAppointments[], now: Date = new Date()) {
  const by = (b: VisitBucket) => visits.filter((v) => bucketOf(v, now) === b);
  const asc = (a: VisitWithAppointments, b: VisitWithAppointments) =>
    a.startAt.localeCompare(b.startAt);
  return {
    proposed: by("proposed").sort(asc),
    confirmed: by("confirmed").sort(asc),
    previous: by("previous").sort((a, b) => asc(b, a)),
  };
}

/** Recorded results of one visit: completed jobs and the amounts actually recorded for them. */
export function visitResults(v: VisitWithAppointments) {
  const done = v.appointments.filter((a) => a.status === "completed");
  return {
    completed: done.length,
    recordedCents: done.reduce((n, a) => n + (a.amountCents ?? 0), 0),
    amountsMissing: done.filter((a) => a.amountCents === null).length,
  };
}

export function visitOutcome(v: VisitWithAppointments, now: Date = new Date()): string {
  if (v.status === "closed")
    return v.closeReason === "deadline" ? "Closed: deadline passed" : "Closed without confirming";
  if (v.status === "canceled") return "Canceled";
  if (v.status === "completed") return "Completed";
  if (v.status === "confirmed" && v.endAt < now.toISOString()) return "Visit date passed";
  if (v.status === "proposed" && v.deadlineAt <= now.toISOString())
    return "Closed: deadline passed";
  return v.status;
}

export interface Attention {
  visitId: string;
  partnerId: string;
  text: string;
  detail: string;
}

/** What needs a decision now: proposed visits that already have requests. */
export function attention(
  visits: VisitWithAppointments[],
  nameOf: (partnerId: string) => string,
  now: Date = new Date(),
): Attention[] {
  return groupVisits(visits, now)
    .proposed.filter((v) => requestCount(v) > 0)
    .map((v) => {
      const n = requestCount(v);
      return {
        visitId: v.id,
        partnerId: v.partnerId,
        text: `Review ${weekdayOf(v.localDate)}'s proposed visit`,
        detail: `${nameOf(v.partnerId)} · ${n} request${n === 1 ? "" : "s"} so far`,
      };
    });
}

export interface NextAction {
  text: string;
  /** Where the primary button goes. */
  kind: "visit" | "arrange" | "share" | "message" | "none";
  visitId?: string;
}

export function partnerNextAction(p: {
  stage: PartnerStageId;
  followUpDate: string;
  today: string;
  communityOn: boolean;
  visits: VisitWithAppointments[];
  now?: Date;
}): NextAction {
  const g = groupVisits(p.visits, p.now);
  const withRequests = g.proposed.find((v) => requestCount(v) > 0);
  if (withRequests)
    return {
      text: `Review ${weekdayOf(withRequests.localDate)}'s proposed visit`,
      kind: "visit",
      visitId: withRequests.id,
    };
  const waiting = g.proposed[0];
  if (waiting)
    return {
      text: `Share the link for ${formatLocalDateShort(waiting.localDate)}'s proposed visit`,
      kind: "visit",
      visitId: waiting.id,
    };
  const upcoming = g.confirmed[0];
  if (upcoming)
    return {
      text: `Visit confirmed for ${formatLocalDateShort(upcoming.localDate)}`,
      kind: "visit",
      visitId: upcoming.id,
    };
  if (p.followUpDate && p.followUpDate <= p.today)
    return { text: "Follow up: your reminder date has come", kind: "message" };
  switch (p.stage) {
    case "prospect":
      return { text: "Make first contact", kind: "message" };
    case "outreach_sent":
      return { text: "Follow up if you have not heard back", kind: "message" };
    case "in_conversation":
    case "interested":
      return { text: "Send details or answer their questions", kind: "message" };
    case "service_day_agreed":
    case "active":
      return p.communityOn
        ? { text: g.previous.length ? "Arrange another visit" : "Arrange a visit", kind: "arrange" }
        : { text: "Share your link so customers can find you", kind: "share" };
    case "not_proceeding":
      return { text: "Nothing to do. Reconnect later if you like.", kind: "none" };
  }
}
