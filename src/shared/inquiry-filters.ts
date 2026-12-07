/**
 * ONE definition of the owner's inquiry lists, used by Manager Home counts, the Inquiries list (demo store)
 * and the Worker's server-side filters. Status-only lists live here; "due" and "dated" also depend on the
 * follow-up date (see matchesInquiryFilter in src/features/manager/types.ts and DUE_SQL in the Worker).
 *
 *  - New: status "new".
 *  - Needs a response: status "contacted" or "quoted". NOT a superset of New: a New inquiry is not in this list.
 *  - Follow-ups due: any open (not completed/closed) record whose follow-up date is today or earlier. It can
 *    overlap New or Needs a response, so the three Home numbers must never be added together.
 *  - Appointment arranged: status "agreed".
 *  - Completed / Closed: those statuses only; "finished" is both.
 */
export const FILTER_STATUSES = {
  new: ["new"],
  "follow-up": ["contacted", "quoted"],
  arranged: ["agreed"],
  completed: ["completed"],
  closed: ["closed"],
  finished: ["completed", "closed"],
} as const;

export type StatusFilterId = keyof typeof FILTER_STATUSES;

/** Every filter value the owner API accepts. Anything else is refused, never treated as "all". */
export const FILTER_IDS = [
  "all",
  "new",
  "follow-up",
  "due",
  "arranged",
  "completed",
  "closed",
  "finished",
  "dated",
] as const;
export type FilterId = (typeof FILTER_IDS)[number];

export const isFilterId = (v: unknown): v is FilterId =>
  typeof v === "string" && (FILTER_IDS as readonly string[]).includes(v);
