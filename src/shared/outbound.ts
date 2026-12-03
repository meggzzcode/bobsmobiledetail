/**
 * Outbound lead + partnership management, shared by the Worker (D1) and the demo store (memory)
 * so both behave identically: lead sources, partnership stages and their mapping to the existing
 * inquiry statuses, follow-up dates, manual-record validation, attribution revenue.
 */
import { z } from "zod";
import {
  EMAIL_RE,
  basePatchShape,
  isRealIsoDate,
  isValidPhone,
  line,
  para,
  todayInGeorgia,
  type InquiryStatusId,
} from "./inquiry";
import { MIN_COMPLETION_DATE } from "./normalize";

// ---- Lead source (small fixed list; "Other" pairs with a short free-text note) -------------------
export const LEAD_SOURCES = [
  { id: "website", label: "Website" },
  { id: "referral", label: "Referral" },
  { id: "partner", label: "Partner" },
  { id: "walk-up", label: "Walk-up / flyer" },
  { id: "social", label: "Facebook / social" },
  { id: "phone", label: "Phone call" },
  { id: "other", label: "Other" },
] as const;
export type LeadSourceId = (typeof LEAD_SOURCES)[number]["id"];
export const LEAD_SOURCE_IDS = LEAD_SOURCES.map((s) => s.id) as [LeadSourceId, ...LeadSourceId[]];
export const leadSourceLabel = (id: string): string =>
  LEAD_SOURCES.find((s) => s.id === id)?.label ?? "";

// ---- Partnership stages --------------------------------------------------------------------------
/**
 * Stages are the owner's outreach pipeline. They live in their own nullable column (`partner_stage`)
 * and never replace the existing status values (new / contacted / quoted / agreed / completed / closed),
 * so existing filters, counts and notifications keep working.
 */
export const PARTNER_STAGES = [
  { id: "prospect", label: "Prospect identified" },
  { id: "outreach_sent", label: "Outreach sent" },
  { id: "in_conversation", label: "In conversation" },
  { id: "interested", label: "Interested" },
  { id: "service_day_agreed", label: "Service day agreed" },
  { id: "active", label: "Active partnership" },
  { id: "not_proceeding", label: "Not proceeding" },
] as const;
export type PartnerStageId = (typeof PARTNER_STAGES)[number]["id"];
export const PARTNER_STAGE_IDS = PARTNER_STAGES.map((s) => s.id) as [
  PartnerStageId,
  ...PartnerStageId[],
];
export const stageLabel = (id: string): string =>
  PARTNER_STAGES.find((s) => s.id === id)?.label ?? "";

/**
 * The stage SHOWN for a partnership. An explicitly set stage always wins. A partnership with no
 * stored stage (every website partnership inquiry, until the owner sets one) is displayed as:
 *   status closed -> Not proceeding, status agreed -> Service day agreed, anything else -> In conversation
 * (they contacted Bob, so a conversation has begun). This is display-only: nothing is written to the
 * database until the owner chooses a stage.
 */
export function effectiveStage(
  stored: PartnerStageId | null,
  status: InquiryStatusId,
): PartnerStageId {
  if (stored) return stored;
  if (status === "closed") return "not_proceeding";
  if (status === "agreed") return "service_day_agreed";
  return "in_conversation";
}

/**
 * Status that goes with a newly chosen stage, so the existing New / Awaiting follow-up / Closed
 * filters and counts stay truthful. Applied only when the same update does not set a status itself.
 *  - Not proceeding  -> Closed (a Completed record stays Completed)
 *  - Service day agreed -> Appointment agreed (when not already beyond it)
 *  - any other stage -> at least Contacted (the owner has picked the record up; reopens a Closed one)
 */
export function statusForStage(stage: PartnerStageId, status: InquiryStatusId): InquiryStatusId {
  if (stage === "not_proceeding") return status === "completed" ? status : "closed";
  if (stage === "service_day_agreed")
    return status === "completed" || status === "agreed" ? status : "agreed";
  return status === "new" || status === "closed" ? "contacted" : status;
}

// ---- Follow-up dates -----------------------------------------------------------------------------
export const MAX_FOLLOW_UP_DAYS_AHEAD = 730;
export type FollowUpBucket = "overdue" | "today" | "upcoming";

/** Records that are finished never ask for a follow-up. */
export const isOpenStatus = (s: InquiryStatusId): boolean => s !== "completed" && s !== "closed";

export function followUpBucket(date: string, today: string = todayInGeorgia()): FollowUpBucket {
  return date < today ? "overdue" : date === today ? "today" : "upcoming";
}

/** Follow-up date rule: not before 2020, not more than two years out (Georgia time). */
export function checkFollowUpDate(date: string, now: Date = new Date()): string | null {
  if (!date) return null;
  if (date < MIN_COMPLETION_DATE) return "Follow-up date is too far in the past";
  const limit = todayInGeorgia(new Date(now.getTime() + MAX_FOLLOW_UP_DAYS_AHEAD * 86_400_000));
  return date > limit ? "Follow-up date is too far ahead" : null;
}

const dateOrEmpty = z
  .string()
  .max(10)
  .refine((s) => s === "" || isRealIsoDate(s), "Invalid date");

// ---- Reference ids --------------------------------------------------------------------------------
/**
 * Website records: Q-XXXXXXXX / P-XXXXXXXX. Records the owner adds by hand: QM-XXXXXXXX / PM-XXXXXXXX
 * (same random alphabet and length, plus an "M"), so the origin is visible in the reference itself.
 */
export const REF_RE = /^(?:Q|P)M?-[A-Z0-9]{8}$/;
export const PARTNER_REF_RE = /^PM?-[A-Z0-9]{8}$/;
export const isPartnerRef = (id: string): boolean => PARTNER_REF_RE.test(id);

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alikes
export function randomCode(length: number): string {
  const n = REF_ALPHABET.length;
  const limit = 256 - (256 % n); // reject the biased tail so every character is equally likely
  let out = "";
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length * 2)))
      if (b < limit && out.length < length) out += REF_ALPHABET[b % n];
  }
  return out;
}
export const newPartnerCode = (): string => randomCode(10);

// ---- Caps ------------------------------------------------------------------------------------------
export const MAX_LOG_ENTRIES = 30;
export const MAX_LOG_TEXT = 500;
export const MAX_SERVICE_DAYS = 20;
export const MAX_ARRANGEMENT = 500;

export interface LogEntry {
  at: string;
  text: string;
}
export interface ServiceDay {
  date: string;
  note: string;
}

const serviceDaySchema = z
  .object({
    date: z.string().max(10).refine(isRealIsoDate, "Invalid date"),
    note: line(120).default(""),
  })
  .strict();

// ---- Manual records (owner-only; no Turnstile) ---------------------------------------------------
const optionalPhone = z
  .string()
  .trim()
  .max(30)
  .refine((s) => s === "" || isValidPhone(s), "Enter a 10-digit phone number")
  .default("");
const optionalEmail = z
  .string()
  .trim()
  .max(254)
  .refine((s) => s === "" || EMAIL_RE.test(s), "Enter a valid email address")
  .default("");

const manualBase = {
  /** Client-generated, makes a double tap on a slow phone connection create ONE record. */
  submissionId: z.uuid(),
  name: line(80).default(""),
  phone: optionalPhone,
  email: optionalEmail,
  org: line(120).default(""),
  location: line(120).default(""),
  leadSource: z.enum(["", ...LEAD_SOURCE_IDS]).default(""),
  leadSourceNote: line(80).default(""),
  /** Private owner notes. */
  note: para(1000).default(""),
  followUpDate: dateOrEmpty.default(""),
};

export const manualQuoteSchema = z
  .object({
    kind: z.literal("quote"),
    ...manualBase,
    /** Free text: make, model, year. */
    vehicle: line(80).default(""),
    partnerId: z.string().regex(PARTNER_REF_RE).nullable().default(null),
  })
  .strict();
export const manualPartnershipSchema = z
  .object({
    kind: z.literal("partnership"),
    ...manualBase,
    stage: z.enum(PARTNER_STAGE_IDS).default("prospect"),
  })
  .strict();

export const manualSchema = z
  .discriminatedUnion("kind", [manualQuoteSchema, manualPartnershipSchema])
  .superRefine((v, ctx) => {
    // Manual records may leave most things out, but must say who they are about.
    if (!v.name && !v.org)
      ctx.addIssue({ code: "custom", path: ["name"], message: "Enter a name or an organization" });
  });
export type ManualInput = z.infer<typeof manualSchema>;

/** Field names only (never submitted values), for error replies. */
export function manualErrorFields(e: z.ZodError): string[] {
  return [...new Set(e.issues.map((i) => String(i.path[0] ?? "request")))];
}

/** Date rules that need a clock (kept out of the schema so tests can fix "now"). */
export function checkManualDates(v: { followUpDate: string }, now: Date = new Date()): string[] {
  return checkFollowUpDate(v.followUpDate, now) ? ["followUpDate"] : [];
}

// ---- Owner updates --------------------------------------------------------------------------------
export const ownerPatchSchema = z
  .object({
    ...basePatchShape,
    followUpDate: dateOrEmpty.nullable().optional(),
    leadSource: z.enum(["", ...LEAD_SOURCE_IDS]).optional(),
    leadSourceNote: line(80).optional(),
    /** Partnership records. */
    partnerStage: z.enum(PARTNER_STAGE_IDS).nullable().optional(),
    arrangement: para(MAX_ARRANGEMENT).optional(),
    /** Appends one timestamped conversation note. */
    addNote: para(MAX_LOG_TEXT).min(1).optional(),
    /** Removes the conversation note with this exact timestamp. */
    deleteNote: z.string().max(40).optional(),
    /** Replaces the list of previous service days. */
    serviceDays: z.array(serviceDaySchema).max(MAX_SERVICE_DAYS).optional(),
    /** Customer records: the referring partnership (null unlinks). */
    partnerId: z.string().regex(PARTNER_REF_RE).nullable().optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Nothing to update");
export type OwnerPatch = z.infer<typeof ownerPatchSchema>;

export function checkServiceDays(days: ServiceDay[], now: Date = new Date()): boolean {
  const today = todayInGeorgia(now);
  return days.every((d) => d.date >= MIN_COMPLETION_DATE && d.date <= today);
}

// ---- DTOs -----------------------------------------------------------------------------------------
export interface PartnerDto {
  /** The stored stage (null until the owner sets one). */
  stage: PartnerStageId | null;
  /** The stage to display (see effectiveStage). */
  effectiveStage: PartnerStageId;
  /** Active quote-link code, or null (none generated / revoked). Owner-only. */
  linkCode: string | null;
  arrangement: string;
  log: LogEntry[];
  serviceDays: ServiceDay[];
}

/** Everything the owner sees about the customers tied to one partnership. */
export interface PartnerActivityDto {
  /** Customer inquiries attributed to this partnership, newest first (capped). */
  inquiries: {
    id: string;
    name: string;
    status: InquiryStatusId;
    receivedAt: string;
    amountCents: number | null;
    completedOn: string;
    service: string;
  }[];
  associatedCount: number;
  completedCount: number;
  /** Sum of the ACTUAL amounts recorded on COMPLETED associated inquiries. Estimates never count. */
  revenueCents: number;
}

/** Same rule as the Worker's SQL: completed AND an actual amount recorded. */
export function summarizeActivity(
  rows: {
    id: string;
    name: string;
    status: InquiryStatusId;
    receivedAt: string;
    completion: { amountCents: number | null; completedOn: string; service: string } | null;
  }[],
  cap = 50,
): PartnerActivityDto {
  const completed = rows.filter((r) => r.status === "completed");
  return {
    inquiries: [...rows]
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
      .slice(0, cap)
      .map((r) => ({
        id: r.id,
        name: r.name,
        status: r.status,
        receivedAt: r.receivedAt,
        amountCents: r.status === "completed" ? (r.completion?.amountCents ?? null) : null,
        completedOn: r.completion?.completedOn ?? "",
        service: r.completion?.service ?? "",
      })),
    associatedCount: rows.length,
    completedCount: completed.length,
    revenueCents: completed.reduce((a, r) => a + (r.completion?.amountCents ?? 0), 0),
  };
}
