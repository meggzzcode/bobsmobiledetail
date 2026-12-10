/**
 * Pure helpers for the public community pages (no React, no I/O).
 *
 * Routing: the site is static, so ONE prerendered shell (`/community/`) serves every community path and the
 * client reads `location.pathname`. The host rewrites `/community/*` to that shell.
 */
import { PARTNER_CODE_RE, isValidPhone, EMAIL_RE } from "@/shared/inquiry";
import { TZ } from "@/shared/scheduling";
import { formatLocalDateLong, formatMoney, formatTimeRange } from "@/features/scheduling/format";
import type { ResidentStatusView } from "@/shared/scheduling-types";
import { NotFoundError } from "@/features/manager/source";
import { SchedulingApiError } from "@/features/scheduling/types";

// ---------------------------------------------------------------- paths
// Path builders and the parser live together in src/shared/community-paths.ts so the links the owner
// prints (Growth promo) and the shell that opens them can never drift apart.
export { PUBLIC_ID_RE, STATUS_TOKEN_RE, parseCommunityPath } from "@/shared/community-paths";
export type { CommunityRoute } from "@/shared/community-paths";
import { statusPath, STATUS_TOKEN_RE } from "@/shared/community-paths";

export const communityHref = (communityId: string) =>
  `/community/${encodeURIComponent(communityId)}`;
export const visitHref = (communityId: string, visitId: string) =>
  `${communityHref(communityId)}/visit/${encodeURIComponent(visitId)}`;
/** Private status link. The token lives ONLY in the fragment (browsers never send a fragment to a server). */
export const statusHref = (token: string, origin = "") => `${origin}${statusPath(token)}`;

/**
 * Normal quote form with the partnership attribution preserved. Attribution is the partnership's public
 * quote-link code (`/request-quote?ref=CODE`, see PARTNER_CODE_RE); the Worker puts it on the public community,
 * visit and status payloads as `quoteRef` (null when the owner has not created a quote link, in which case
 * this is the plain quote form). A community's own public id is NOT a quote code and is never used here.
 */
export function privateQuoteHref(attribution?: string): string {
  return attribution && PARTNER_CODE_RE.test(attribution)
    ? `/request-quote?ref=${attribution}`
    : "/request-quote";
}

/** True when a query failed because the community, visit or reservation does not exist. */
export const isNotFound = (e: unknown): boolean =>
  e instanceof NotFoundError || (e instanceof SchedulingApiError && e.code === "not_found");

/**
 * Read the private token from the URL FRAGMENT only. The fragment stays in the address bar on purpose: that is what
 * lets a resident bookmark, copy or re-open the link later (browsers never send a fragment to a server or in a
 * Referer header). It is never taken from the path or query, never logged, and never written to browser storage:
 * the address bar IS the saved link.
 */
export function readFragmentToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  return raw || null;
}

// ---------------------------------------------------------------- display
const weekdayFmt = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long" });
const monthDayFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  month: "long",
  day: "numeric",
});
const hourFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ,
  hour: "numeric",
  minute: "2-digit",
});
const clean = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

/** "5 PM" / "5:30 PM" (Georgia time). */
export function formatClock(iso: string): string {
  return clean(hourFmt.format(new Date(iso))).replace(":00 ", " ");
}
/** Always "Thursday, December 10": weekday AND date, so a deadline is never ambiguous. Georgia time. */
export function formatDeadlineDay(iso: string): string {
  const d = new Date(iso);
  return `${weekdayFmt.format(d)}, ${monthDayFmt.format(d)}`;
}
/** "Decision by Thursday, December 10 at 5 PM." The date by which Bob decides whether a proposed visit goes ahead. */
export function deadlineSentence(deadlineAt: string): string {
  return `Decision by ${formatDeadlineDay(deadlineAt)} at ${formatClock(deadlineAt)}.`;
}
/** "Thursday, December 10 at 5 PM" */
export const deadlineShort = (deadlineAt: string): string =>
  `${formatDeadlineDay(deadlineAt)} at ${formatClock(deadlineAt)}`;

/** The provisional promise, in one place: held, not confirmed, a decision date, and not guaranteed. */
export const provisionalLead = (deadlineAt: string): string =>
  `Your time is held provisionally. It is not a confirmed appointment yet. Decision by ${deadlineShort(deadlineAt)}. Until then the visit is not guaranteed to go ahead.`;

/** True once the decision/booking deadline of a visit has passed (the server enforces the same cut-off). */
export const deadlinePassed = (deadlineAt: string, now: Date = new Date()): boolean =>
  new Date(deadlineAt).getTime() <= now.getTime();

/** 90 -> "1 hr 30 min", 45 -> "45 min". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
export { formatMoney };

// ---------------------------------------------------------------- request form
export interface RequestFormState {
  name: string;
  phone: string;
  vehicle: string;
  vehicleColor: string;
  email: string;
  notes: string;
  slotIndex: number | null;
  suitable: boolean;
}
export const EMPTY_REQUEST: RequestFormState = {
  name: "",
  phone: "",
  vehicle: "",
  vehicleColor: "",
  email: "",
  notes: "",
  slotIndex: null,
  suitable: false,
};
export type RequestField =
  "slot" | "name" | "phone" | "vehicle" | "email" | "vehicleColor" | "notes" | "suitable";
export type RequestErrors = Partial<Record<RequestField, string>>;
export const REQUEST_ORDER: RequestField[] = [
  "slot",
  "name",
  "phone",
  "vehicle",
  "vehicleColor",
  "email",
  "notes",
  "suitable",
];
export const REQUEST_LABEL: Record<RequestField, string> = {
  slot: "Appointment time",
  name: "Your name",
  phone: "Mobile phone",
  vehicle: "Vehicle make and model",
  vehicleColor: "Vehicle color",
  email: "Email",
  notes: "Notes",
  suitable: "Vehicle suitability",
};
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Same patterns as src/shared/inquiry.ts (the Worker re-validates everything). */
export function validateRequest(
  s: RequestFormState,
  opts: { needsSuitability: boolean },
): RequestErrors {
  const e: RequestErrors = {};
  if (s.slotIndex === null) e.slot = "Choose an appointment time.";
  const name = s.name.trim();
  if (!name) e.name = "Enter your name.";
  else if (name.length > 80 || CONTROL.test(name)) e.name = "Use up to 80 characters.";
  if (!s.phone.trim()) e.phone = "Enter your mobile phone number.";
  else if (!isValidPhone(s.phone)) e.phone = "Enter a 10-digit mobile phone number.";
  const vehicle = s.vehicle.trim();
  if (!vehicle) e.vehicle = "Enter your vehicle's make and model.";
  else if (vehicle.length > 80 || CONTROL.test(vehicle)) e.vehicle = "Use up to 80 characters.";
  const color = s.vehicleColor.trim();
  if (color && (color.length > 40 || CONTROL.test(color)))
    e.vehicleColor = "Use up to 40 characters.";
  const email = s.email.trim();
  if (email && (email.length > 254 || !EMAIL_RE.test(email)))
    e.email = "Enter a valid email address.";
  if (s.notes.trim().length > 200) e.notes = "Keep notes to 200 characters.";
  if (opts.needsSuitability && !s.suitable) e.suitable = "Please confirm this to continue.";
  return e;
}

/** Appointment details as plain text (copy / save). Public details only. */
export function appointmentText(v: {
  ref: string;
  communityName: string;
  dateLong: string;
  timeRange: string;
  durationMin: number;
  serviceName: string;
  priceCents: number;
  arrival: string;
  contactPhone: string;
  status: string;
}): string {
  return [
    v.status,
    `Reference: ${v.ref}`,
    `Community: ${v.communityName}`,
    `Date: ${v.dateLong}`,
    `Time: ${v.timeRange}`,
    `Service: ${v.serviceName} (about ${formatDuration(v.durationMin)})`,
    `Price: ${formatMoney(v.priceCents)}`,
    ...(v.arrival ? [`Arrival: ${v.arrival}`] : []),
    `Questions or changes: ${v.contactPhone}`,
  ].join("\n");
}

/** Copy to clipboard; false when the browser refuses (no permission, insecure context). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function detailsText(s: ResidentStatusView): string {
  return appointmentText({
    ref: s.ref,
    communityName: s.communityName,
    dateLong: formatLocalDateLong(s.localDate),
    timeRange: formatTimeRange(s.startAt, s.endAt),
    durationMin: s.durationMin,
    serviceName: s.serviceName,
    priceCents: s.priceCents,
    arrival: s.arrival,
    contactPhone: s.contactPhone,
    status: "Your appointment is confirmed.",
  });
}
