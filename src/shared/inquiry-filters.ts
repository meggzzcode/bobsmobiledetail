/**
 * ONE definition of the Business Manager inquiry filters (New / Contacted or priced / Follow-ups due /
 * Appointment arranged / Completed / Closed). The Worker builds its SQL from it (list, search, counts, Home)
 * and the demo/offline Manager filters (src/features/manager/types.ts) are checked against it by
 * worker/test/audit-backend.test.ts. An UNSUPPORTED filter is never "everything": the API answers 400
 * (`isInquiryFilterId`).
 */
import { INQUIRY_FILTER_IDS, type InquiryFilterId } from "./settings";

export type { InquiryFilterId };

/** Status sets for the status-based filters ("all", "dated" and "due" are not status sets). */
export const FILTER_STATUSES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  new: ["new"],
  /** Everything still to deal with: not completed and not closed. */
  open: ["new", "contacted", "quoted", "agreed"],
  /** Contacted or priced. Who owes the next reply is not recorded, so it is not called "needs a response". */
  "follow-up": ["contacted", "quoted"],
  /** An appointment is arranged (status agreed). */
  arranged: ["agreed"],
  completed: ["completed"],
  /** Status "closed" ONLY. */
  closed: ["closed"],
  /** completed + closed (the old meaning of "closed"). */
  finished: ["completed", "closed"],
});

/**
 * Finished records never nag, with one exception (see `reminderLive`): they are otherwise excluded from
 * "dated" and "due".
 */
export const FINISHED_STATUSES = ["completed", "closed"] as const;

export const isInquiryFilterId = (v: unknown): v is InquiryFilterId =>
  typeof v === "string" && (INQUIRY_FILTER_IDS as readonly string[]).includes(v);

/** The statuses a status-based filter selects, or undefined (all / dated / due / unknown). Never throws. */
export const statusesFor = (f: string | null | undefined): readonly string[] | undefined =>
  f && Object.prototype.hasOwnProperty.call(FILTER_STATUSES, f) ? FILTER_STATUSES[f] : undefined;

/**
 * A customer (quote record) with an agreed appointment is not nagged: the follow-up date is kept but is not
 * "due" while the status stays agreed. It comes back if the record leaves that status (e.g. the appointment
 * is canceled). Partnership records keep their reminders.
 */
export const remindersPaused = (i: { status: string; kind?: string }): boolean =>
  i.kind === "quote" && i.status === "agreed";

/**
 * Does this record's follow-up date count as a reminder? Open records: yes. A completed one only when the date
 * is on or after the day the job was done (a "next wash" reminder). Closed records never.
 */
export const reminderLive = (
  status: string,
  followUpDate: string | null | undefined,
  completedOn: string | null | undefined,
): boolean =>
  !!followUpDate &&
  (!(FINISHED_STATUSES as readonly string[]).includes(status) ||
    (status === "completed" && !!completedOn && followUpDate >= completedOn));

/** Reference implementation of every filter on a plain record (tests compare the SQL and the demo with it). */
export function inquiryMatches(
  i: { status: string; kind?: string; followUpDate?: string | null; completedOn?: string | null },
  f: InquiryFilterId,
  today = "",
): boolean {
  if (f === "all") return true;
  const live = reminderLive(i.status, i.followUpDate, i.completedOn);
  if (f === "dated") return live;
  if (f === "due") return live && !!today && i.followUpDate! <= today && !remindersPaused(i);
  return statusesFor(f)?.includes(i.status) ?? false;
}

export const INQUIRY_KINDS = ["quote", "partnership"] as const;
export const INQUIRY_ORIGINS = ["website", "manual"] as const;
