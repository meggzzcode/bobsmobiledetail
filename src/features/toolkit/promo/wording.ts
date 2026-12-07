/**
 * Owner-facing share text for community visits. Pure and state-aware: wording follows the visit's
 * real status, a closed or expired visit is never promoted, and "not going ahead" never blames demand.
 * Nothing is sent from here; the owner copies or shares it.
 */
import {
  formatLocalDateLong,
  formatMoney,
  formatTime,
  formatTimeRange,
} from "@/features/scheduling/format";
import type { VisitWithAppointments } from "@/shared/scheduling-types";

export type PromoState = "proposed" | "confirmed" | "ended";

export function promoState(
  v: Pick<VisitWithAppointments, "status" | "deadlineAt">,
  now: Date = new Date(),
): PromoState {
  if (v.status === "confirmed") return "confirmed";
  if (v.status === "proposed" && now.toISOString() < v.deadlineAt) return "proposed";
  return "ended";
}

export const CLOSED_TEXT =
  "This proposed community visit will not be going ahead. You're welcome to request an individual detailing appointment or check the community page for future dates.";

export interface ShareCtx {
  businessName: string;
  communityName: string;
  visitUrl: string;
  communityUrl: string;
}

export const deadlineText = (v: Pick<VisitWithAppointments, "deadlineAt">): string =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
    .format(new Date(v.deadlineAt))
    .replace(/[\u202f\u00a0]/g, " ");

const priceLine = (v: VisitWithAppointments) =>
  `${v.service.name}, ${formatMoney(v.service.priceCents)} per vehicle`;

/** Ready-to-share announcement for a visit, worded for its current state. */
export function announcement(
  v: VisitWithAppointments,
  c: ShareCtx,
  now: Date = new Date(),
): string {
  const when = `${formatLocalDateLong(v.localDate)}, ${formatTimeRange(v.startAt, v.endAt)}`;
  const state = promoState(v, now);
  if (state === "confirmed")
    return [
      `Confirmed: ${c.businessName} will be at ${c.communityName} on ${when}.`,
      `${priceLine(v)}.`,
      v.available > 0
        ? `${v.available} appointment time${v.available === 1 ? "" : "s"} still available. Book a time: ${c.visitUrl}`
        : `All appointment times are taken. See the community page for future dates: ${c.communityUrl}`,
    ].join("\n");
  if (state === "proposed")
    return [
      `Proposed community visit: ${c.businessName} is planning to detail vehicles at ${c.communityName} on ${when}.`,
      `${priceLine(v)}.`,
      `Request a time: ${c.visitUrl}`,
      `Decision by ${deadlineText(v)}. A time you request is provisional until the visit is confirmed.`,
    ].join("\n");
  // Closed, expired, canceled: never promote the visit itself.
  if (v.status === "canceled")
    return `The community visit on ${formatLocalDateLong(v.localDate)} has been canceled. You're welcome to request an individual detailing appointment or check the community page for future dates: ${c.communityUrl}`;
  return `${CLOSED_TEXT} ${c.communityUrl}`;
}

/** Permanent community page text (always valid). */
export function communityShareText(
  c: Pick<ShareCtx, "businessName" | "communityName" | "communityUrl">,
): string {
  return `Convenient mobile detailing from ${c.businessName}, right here at ${c.communityName}. Choose an upcoming visit and select a time that works for you: ${c.communityUrl}`;
}

/** Message the owner may send to one customer after a decision. Never mentions demand. */
export function customerMessage(
  v: VisitWithAppointments,
  a: { customerName: string; startAt: string },
  c: Pick<ShareCtx, "businessName" | "communityName" | "communityUrl">,
): string {
  const first = a.customerName.trim().split(/\s+/)[0] || "there";
  const day = formatLocalDateLong(v.localDate);
  if (v.status === "confirmed")
    return `Hi ${first}, this is ${c.businessName}. Your ${v.service.name} at ${c.communityName} is confirmed for ${day} at ${formatTime(a.startAt)}.`;
  if (v.status === "canceled")
    return `Hi ${first}, this is ${c.businessName}. I'm sorry: the community visit on ${day} has been canceled. You're welcome to request an individual detailing appointment or check the community page for future dates: ${c.communityUrl}`;
  return `Hi ${first}, this is ${c.businessName}. ${CLOSED_TEXT} ${c.communityUrl}`;
}
