/**
 * Inquiry contract shared by the website form and the Cloudflare Worker.
 * The Worker re-validates every submission with these schemas; frontend validation is a convenience only.
 * Schemas are strict: unknown fields are rejected, lengths are capped.
 */
import { z } from "zod";
import { REFERRAL_CODE_RE } from "./referral";
import { MAX_AMOUNT_DOLLARS, MIN_COMPLETION_DATE } from "./normalize";
import { GEORGIA_TZ, todayInGeorgia } from "./georgia-date";
import { PARTNER_CODE_RE } from "./partner-code";
import { PHOTO_TOKEN_RE } from "./photo";
import type { PartnerDto } from "./outbound";
import type { PricingSnapshot } from "./pricing";

export const VEHICLE_IDS = ["car", "suv", "truck", "large-suv", "other"] as const;
export const CONCERN_IDS = [
  "interior",
  "exterior",
  "both",
  "pet-hair",
  "stains",
  "everyday",
  "unsure",
] as const;
export const CONDITION_CHOICES = ["light", "everyday", "extra", "unsure"] as const;
export const CONTACT_PREFERENCES = ["text", "call", "email"] as const;
export type ContactPreference = (typeof CONTACT_PREFERENCES)[number];
export const TIME_WINDOW_IDS = ["morning", "afternoon", "late-afternoon", "flexible"] as const;

export const INQUIRY_STATUSES = [
  "new",
  "contacted",
  "quoted",
  "agreed",
  "completed",
  "closed",
] as const;
export type InquiryStatusId = (typeof INQUIRY_STATUSES)[number];

export { GEORGIA_TZ, todayInGeorgia };
/** Farthest-out preferred date accepted (days from today in Georgia). */
export const MAX_DATE_AHEAD_DAYS = 400;

export function isRealIsoDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

export function isValidPhone(v: string): boolean {
  if (!/^[\d\s()+.-]+$/.test(v.trim())) return false;
  const digits = v.replace(/\D/g, "");
  return digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
}

// Control characters (including newlines) are never legitimate in single-line fields.
// eslint-disable-next-line no-control-regex
const NO_CONTROL = /^[^\u0000-\u001f\u007f]*$/;

export const line = (max: number) =>
  z.string().trim().max(max).regex(NO_CONTROL, "No control characters");
const requiredLine = (max: number) => line(max).min(1);
export const para = (max: number) => z.string().trim().max(max);

const phone = z.string().trim().max(30).refine(isValidPhone, "Enter a 10-digit phone number");
/** Conservative charset: stays safe when placed in a mailto: link (no ?, &, spaces or separators). */
export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
const email = z.string().trim().max(254).regex(EMAIL_RE, "Enter a valid email address");

/** Optional preferred date: "" or a real YYYY-MM-DD that is today-or-later in Georgia. */
const preferredDate = z
  .string()
  .max(10)
  .refine((s) => s === "" || isRealIsoDate(s), "Invalid date");

const submissionId = z.uuid();

/** Partner quote-link code (dependency-free copy in ./partner-code, re-exported here). */
export { PARTNER_CODE_RE };

/** Stable service id (a slug) or "help-me-choose". */
const serviceIdField = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/, "Invalid service");
const zipField = z.string().regex(/^\d{5}$/, "Enter a 5-digit ZIP code");
/** The numbers the browser displayed. Used only to detect a mismatch; never trusted for price. */
export const estimateSeenSchema = z
  .object({
    subtotalCents: z.number().int().min(0).max(100_000_000),
    totalCents: z.number().int().min(0).max(100_000_000).nullable(),
  })
  .strict();

/**
 * Quote request. Backward compatible: every new field is optional, so a form built before vehicle-specific
 * pricing (single `concern`, required `email` and `location`) still validates. Rules enforced here:
 *  - concerns: `concerns` (array, "unsure" is exclusive) or the old single `concern`; at least one.
 *  - email is OPTIONAL unless the contact preference is "email" (the default when omitted). An absent email is
 *    stored as an empty string; a placeholder address is never invented.
 *  - location: the old single `location`, or `city` + `zip` (the Worker composes `location` from them).
 */
export const quoteSchema = z
  .object({
    kind: z.literal("quote"),
    submissionId,
    firstName: requiredLine(60),
    /** Optional in the contract (older forms); the booking form requires it. */
    lastName: line(60).optional(),
    phone,
    email: z.union([email, z.literal("")]).default(""),
    vehicle: z.enum(VEHICLE_IDS),
    concern: z.enum(CONCERN_IDS).optional(),
    concerns: z
      .array(z.enum(CONCERN_IDS))
      .max(CONCERN_IDS.length)
      .refine((a) => new Set(a).size === a.length, "Duplicate concerns")
      .refine((a) => !a.includes("unsure") || a.length === 1, "Not sure cannot be combined")
      .optional(),
    conditionChoice: z.enum(CONDITION_CHOICES).optional(),
    location: line(80).default(""),
    city: line(60).optional(),
    /** Optional street address, so Bob does not have to ask for it and type it later. */
    street: line(100).optional(),
    zip: zipField.optional(),
    makeModel: line(80).default(""),
    service: line(80).default(""),
    /** Stable service id the customer chose, or "help-me-choose". */
    serviceId: serviceIdField.optional(),
    /** Stable ids of the optional extras the customer added. */
    extras: z
      .array(serviceIdField)
      .max(12)
      .refine((a) => new Set(a).size === a.length, "Duplicate extras")
      .optional(),
    contactPreference: z.enum(CONTACT_PREFERENCES).optional(),
    additionalVehicle: z.boolean().optional(),
    vehicle2: z.enum(VEHICLE_IDS).optional(),
    makeModel2: line(80).optional(),
    condition: para(500).default(""),
    date: preferredDate.default(""),
    time: z.enum(["", ...TIME_WINDOW_IDS]).default(""),
    flexibleDates: z.boolean().default(false),
    recurring: z.boolean().default(false),
    notes: para(1500).default(""),
    /** Version of the pricing config the customer saw (see src/shared/pricing.ts pricingVersionOf). */
    pricingVersion: z
      .string()
      .regex(/^p\d+-[0-9a-f]{8,32}$/, "Invalid pricing version")
      .optional(),
    estimateSeen: estimateSeenSchema.nullable().optional(),
    /** Miles the Worker worked out from the full address, signed so the browser cannot choose its own. */
    travel: z
      .object({
        miles: z.number().int().min(0).max(5000),
        sig: z.string().regex(/^[0-9a-f]{32}$/),
      })
      .strict()
      .optional(),
    /** Upload session holding this request's photos. Never stored with the request. */
    photoToken: z.string().regex(PHOTO_TOKEN_RE).optional(),
    /** Where the visitor first came from (src/shared/source.ts). Never personal data. */
    source: line(130).optional(),
    /** Optional partner quote-link code (public form only; resolved server-side, never stored as text). */
    partnerRef: z.string().regex(PARTNER_CODE_RE, "Invalid code").optional(),
    /** "Send a friend" code (public form only; used once to note who sent them, never stored as text). */
    friendCode: z.string().regex(REFERRAL_CODE_RE).optional(),
  })
  .strict()
  // Only an old form (no serviceId) has to say what needs attention; "help-me-choose" is enough by itself.
  .refine((v) => v.concern !== undefined || !!v.concerns?.length || v.serviceId !== undefined, {
    path: ["concerns"],
    message: "Choose what needs attention",
  })
  .refine((v) => (v.contactPreference ?? "email") !== "email" || v.email !== "", {
    path: ["email"],
    message: "Enter your email address",
  })
  .refine((v) => v.location !== "" || (!!v.city && !!v.zip), {
    path: ["location"],
    message: "Enter your city and ZIP code",
  });

/** The customer's concerns as one list (new `concerns`, else the old single `concern`). */
export const concernList = (v: Pick<QuoteInquiryInput, "concern" | "concerns">): string[] =>
  v.concerns ?? (v.concern ? [v.concern] : []);

export const partnershipSchema = z
  .object({
    kind: z.literal("partnership"),
    submissionId,
    name: requiredLine(80),
    phone,
    email,
    org: requiredLine(120),
    location: requiredLine(120),
    type: line(80).default(""),
    arrangement: line(80).default(""),
    timeframe: line(80).default(""),
    interest: line(120).default(""),
    notes: para(1500).default(""),
    source: line(130).optional(),
  })
  .strict();

export const inquirySchema = z.discriminatedUnion("kind", [quoteSchema, partnershipSchema]);

export type QuoteInquiryInput = z.infer<typeof quoteSchema>;
export type PartnershipInquiryInput = z.infer<typeof partnershipSchema>;
export type InquiryInput = z.infer<typeof inquirySchema>;

/** The public submission envelope: the inquiry plus a Turnstile token. */
export const submissionEnvelopeSchema = z
  .object({
    turnstileToken: z.string().max(4096).default(""),
    inquiry: z.unknown(),
  })
  .strict();

/** Latest acceptable preferred date (YYYY-MM-DD, Georgia time). */
export function latestPreferredDate(now: Date = new Date()): string {
  return todayInGeorgia(new Date(now.getTime() + MAX_DATE_AHEAD_DAYS * 86_400_000));
}

/** Date rule applied server-side (kept separate so it can be tested with a fixed clock). */
export function checkPreferredDate(date: string, now: Date = new Date()): string | null {
  if (!date) return null;
  const today = todayInGeorgia(now);
  if (date < today) return "Preferred date is in the past";
  const limit = new Date(now.getTime() + MAX_DATE_AHEAD_DAYS * 86_400_000);
  if (date > todayInGeorgia(limit)) return "Preferred date is too far ahead";
  return null;
}

/** Optional service completion details. Every field may be left empty. Amount is in dollars (max 2 decimals). */
export const completionSchema = z
  .object({
    service: line(120).default(""),
    amount: z
      .number()
      .min(0)
      .max(MAX_AMOUNT_DOLLARS)
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "At most 2 decimals")
      .nullable()
      .default(null),
    completedOn: z
      .string()
      .max(10)
      .refine((s) => s === "" || isRealIsoDate(s), "Invalid date")
      .default(""),
    notes: para(1000).default(""),
  })
  .strict();
export type CompletionInput = z.infer<typeof completionSchema>;

/** Completion date rule: real date, not before 2020 and not in the future (Georgia time). */
export function checkCompletionDate(date: string, now: Date = new Date()): string | null {
  if (!date) return null;
  if (date < MIN_COMPLETION_DATE) return "Completion date is too far in the past";
  if (date > todayInGeorgia(now)) return "Completion date is in the future";
  return null;
}

export const basePatchShape = {
  status: z.enum(INQUIRY_STATUSES).optional(),
  note: z.string().max(4000).optional(),
  /** A details object replaces the stored details; null clears them. */
  completion: completionSchema.nullable().optional(),
};
export const patchSchema = z
  .object(basePatchShape)
  .strict()
  .refine(
    (v) => v.status !== undefined || v.note !== undefined || v.completion !== undefined,
    "Nothing to update",
  );

export const pushSubscriptionSchema = z
  .object({
    endpoint: z.url().max(2048).startsWith("https://"),
    keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }).strict(),
  })
  .strict();

/** Row returned to the owner UI. Mirrors the manager's Inquiry shape closely. */
export interface OwnerInquiryDto {
  id: string;
  kind: "quote" | "partnership";
  status: InquiryStatusId;
  note: string;
  receivedAt: string;
  updatedAt: string;
  name: string;
  phone: string;
  email: string;
  location: string;
  details: Record<string, string | boolean>;
  /** Optional service completion details (null until recorded). */
  completion: CompletionDto | null;
  /** "website" = submitted through the public form; "manual" = added by the owner. */
  origin: "website" | "manual";
  /** One of LEAD_SOURCES ids, or "". */
  leadSource: string;
  leadSourceNote: string;
  /** YYYY-MM-DD, or "". */
  followUpDate: string;
  /** Customer records only: the partnership that referred them. */
  referredBy: { id: string; label: string } | null;
  /** Partnership records only. */
  partner: PartnerDto | null;
  /**
   * Quote requests only: exactly what the customer saw when they submitted (null for requests made before
   * vehicle-specific pricing, and for owner-added records). Immutable; never recomputed.
   */
  pricing?: PricingSnapshot | null;
}

export interface CompletionDto {
  service: string;
  /** Actual amount charged, in cents. */
  amountCents: number | null;
  /** YYYY-MM-DD, or "". */
  completedOn: string;
  notes: string;
}

/** Why a past inquiry is shown as a possible match. Never a name. */
export type MatchReason = "phone" | "email" | "organization";
export interface HistoryMatchDto {
  inquiry: OwnerInquiryDto;
  matchedBy: MatchReason[];
}
