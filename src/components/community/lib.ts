/**
 * Pure helpers for the public community pages (no React, no I/O).
 *
 * Routing: the site is static, so ONE prerendered shell (`/community/`) serves every community path and the
 * client reads `location.pathname`. The host rewrites `/community/*` to that shell.
 */
import { PARTNER_CODE_RE, isValidPhone, EMAIL_RE } from "@/shared/inquiry";
import { TZ } from "@/shared/scheduling";
import { formatMoney } from "@/features/scheduling/format";
import { NotFoundError } from "@/features/manager/source";
import { SchedulingApiError } from "@/features/scheduling/types";

// ---------------------------------------------------------------- paths
export type CommunityRoute =
  | { kind: "index" }
  | { kind: "community"; communityId: string }
  | { kind: "visit"; communityId: string; visitId: string }
  | { kind: "status" }
  | { kind: "not-found" };

/** Ids are random url-safe strings. Anything else is "not found" without ever calling the API. */
export const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
/** Resident status tokens (random, url-safe). Only ever read from the URL fragment. */
export const STATUS_TOKEN_RE = /^[A-Za-z0-9_-]{8,128}$/;

const safeDecode = (s: string): string | null => {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
};

/** `/community`, `/community/`, `/community/{id}`, `/community/{id}/visit/{visitId}`, `/community/status/`. */
export function parseCommunityPath(pathname: string): CommunityRoute {
  const clean = pathname.split(/[?#]/)[0] ?? "";
  const segs = clean.split("/").filter(Boolean).map(safeDecode);
  if (segs[0] !== "community") return { kind: "not-found" };
  const rest = segs.slice(1);
  if (rest.some((s) => s === null)) return { kind: "not-found" };
  const [a, b, c, ...extra] = rest as string[];
  if (a === undefined) return { kind: "index" };
  if (a === "status") return b === undefined ? { kind: "status" } : { kind: "not-found" };
  if (!PUBLIC_ID_RE.test(a)) return { kind: "not-found" };
  if (b === undefined) return { kind: "community", communityId: a };
  if (b === "visit" && c !== undefined && extra.length === 0 && PUBLIC_ID_RE.test(c))
    return { kind: "visit", communityId: a, visitId: c };
  return { kind: "not-found" };
}

export const communityHref = (communityId: string) =>
  `/community/${encodeURIComponent(communityId)}`;
export const visitHref = (communityId: string, visitId: string) =>
  `${communityHref(communityId)}/visit/${encodeURIComponent(visitId)}`;
/** Private status link. The token lives ONLY in the fragment (browsers never send a fragment to a server). */
export const statusHref = (token: string, origin = "") => `${origin}/community/status/#${token}`;

/**
 * Normal quote form with the partnership attribution preserved. Attribution today is the partner quote-link
 * code `/request-quote?ref=CODE` (10 characters, see PARTNER_CODE_RE). A community's public id is a different,
 * random identifier, so it is passed as `ref` only when it is itself a well-formed code; otherwise the link
 * is the plain quote form (the quote page would drop a malformed `ref` anyway). If the Worker exposes the
 * partner code on the public community payload, pass it here.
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
 * Read the private token from the URL FRAGMENT only, then remove it from the address bar and history entry.
 * It is never taken from the path or query, never logged, and never stored.
 */
export function takeFragmentToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = window.location.hash.replace(/^#/, "");
  if (!raw) return null;
  try {
    window.history.replaceState(
      window.history.state,
      "",
      window.location.pathname + window.location.search,
    );
  } catch {
    /* some embedded browsers refuse history changes: the token still stays out of every request URL */
  }
  return raw;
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
/** "Thursday" when within a week of `now`, otherwise "Thursday, December 10". Georgia time. */
export function formatDeadlineDay(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const day = weekdayFmt.format(d);
  const within = Math.abs(d.getTime() - now.getTime()) < 6 * 24 * 3600_000;
  return within ? day : `${day}, ${monthDayFmt.format(d)}`;
}
/** "We'll confirm whether the visit is going ahead by Thursday at 5 PM." */
export function deadlineSentence(deadlineAt: string, now?: Date): string {
  return `We'll confirm whether the visit is going ahead by ${formatDeadlineDay(deadlineAt, now)} at ${formatClock(deadlineAt)}.`;
}
/** "Thursday at 5 PM" */
export const deadlineShort = (deadlineAt: string, now?: Date): string =>
  `${formatDeadlineDay(deadlineAt, now)} at ${formatClock(deadlineAt)}`;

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
