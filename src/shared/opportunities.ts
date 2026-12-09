/**
 * Customer Opportunities: shared contract (site + Worker). Rules-based only, no AI.
 * An opportunity is a fact-supported reason for the owner to contact someone. It is not a
 * promised sale, not consent, and nothing is ever sent automatically.
 */

export const OPPORTUNITY_CATEGORIES = [
  "returning",
  "maintenance",
  "quote",
  "vehicle",
  "partner",
  "review",
  "referral",
] as const;
export type OpportunityCategory = (typeof OPPORTUNITY_CATEGORIES)[number];

/** Owner-facing filter chips. "other" = vehicle, partner, review, referral. */
export const OPPORTUNITY_FILTERS = ["all", "returning", "quote", "maintenance", "other"] as const;
export type OpportunityFilter = (typeof OPPORTUNITY_FILTERS)[number];

export const OPPORTUNITY_STATES = [
  "available",
  "snoozed",
  "reached_out",
  "dismissed",
  "resolved",
  "suppressed",
] as const;
export type OpportunityState = (typeof OPPORTUNITY_STATES)[number];

/** Owner actions that persist. Opening a phone/SMS/email app is NOT one of them. */
export const OPPORTUNITY_ACTIONS = ["reached_out", "snooze", "dismiss"] as const;
export type OpportunityAction = (typeof OPPORTUNITY_ACTIONS)[number];

export interface OpportunitySettings {
  returningDays: 30 | 60 | 90 | 120 | 180;
  maintenanceDays: 14 | 30 | 45 | 60 | 90;
  quoteDays: 3 | 7 | 14 | 21 | 30;
  partnerDays: 30 | 60 | 90 | 120 | 180;
  /** Days after a completed service in which a review opportunity is offered. */
  reviewWindowDays: 1 | 2 | 3 | 5 | 7;
  /** Completed jobs needed before a referral opportunity appears. */
  referralMinJobs: 2 | 3 | 4 | 5;
  enabled: Record<OpportunityCategory, boolean>;
}

export const DEFAULT_OPPORTUNITY_SETTINGS: OpportunitySettings = {
  returningDays: 90,
  maintenanceDays: 30,
  quoteDays: 7,
  partnerDays: 60,
  reviewWindowDays: 3,
  referralMinJobs: 2,
  enabled: {
    returning: true,
    maintenance: true,
    quote: true,
    vehicle: true,
    partner: true,
    review: true,
    referral: true,
  },
};

export const SETTING_CHOICES = {
  returningDays: [30, 60, 90, 120, 180],
  maintenanceDays: [14, 30, 45, 60, 90],
  quoteDays: [3, 7, 14, 21, 30],
  partnerDays: [30, 60, 90, 120, 180],
  reviewWindowDays: [1, 2, 3, 5, 7],
  referralMinJobs: [2, 3, 4, 5],
} as const;

/** Deterministic priority (lower first). No scores. Community deadlines stay in the existing workflow. */
export const CATEGORY_PRIORITY: Record<OpportunityCategory, number> = {
  quote: 1,
  maintenance: 2,
  vehicle: 2,
  returning: 3,
  partner: 3,
  review: 4,
  referral: 5,
};

/** One reason an opportunity exists. `key` is stable: category + record id + triggering event date. */
export interface OpportunityReason {
  category: OpportunityCategory;
  /** e.g. "returning:<inquiryId>:2026-03-04". Same event => same key, forever. */
  key: string;
  /** Short owner text, e.g. "Last detail 94 days ago". */
  label: string;
  /** What to discuss (a topic, not a script). */
  topic: string;
  /** Local (Georgia) date the clock started, YYYY-MM-DD. */
  sinceDate: string;
  state: OpportunityState;
  /** Snooze/reached-out hold ends on this date (YYYY-MM-DD) when set. */
  untilDate?: string;
}

export type ContactMethod = "call" | "text" | "email";

export interface OpportunityCard {
  /** Stable per consolidated customer (primary record id). */
  cardId: string;
  /** Primary record for "View customer". */
  inquiryId: string;
  /** Present for partner opportunities: link to My Partnerships record. */
  partnerInquiryId?: string;
  name: string;
  vehicle: string;
  primary: OpportunityReason;
  secondary: OpportunityReason[];
  lastService?: { date: string; service: string; amountCents: number | null };
  /** Owner's communicated price (never the website estimate). */
  quoteAmountCents?: number | null;
  /** Contact methods that exist AND are not restricted, preferred first. Never invented. */
  methods: ContactMethod[];
  /** Count of other records that may be the same person (never merged automatically). */
  possibleRelated: number;
  /** Review destination configured (review actions hidden otherwise). */
  reviewLinkConfigured: boolean;
}

export interface OpportunityList {
  cards: OpportunityCard[];
  counts: Record<OpportunityFilter, number>;
  nextCursor: string | null;
  settings: OpportunitySettings;
}

export interface OpportunitySummary {
  /** Number of consolidated cards available now. Home shows this only when > 0. */
  total: number;
}

export interface OpportunityActionRequest {
  /** Reason key (see OpportunityReason.key). */
  key: string;
  action: OpportunityAction;
  /** Required for snooze (hold until this date, YYYY-MM-DD, Georgia-today or later). Optional for reached_out: informational only, because a handled reason is never re-created (no cooldown repeats). */
  untilDate?: string;
  /** Idempotency: same id twice has the same effect once. */
  requestId: string;
}

/** Owner-recorded "Do not suggest promotional contact" for one customer record. */
export interface OpportunityRestrictionRequest {
  inquiryId: string;
  restricted: boolean;
}

/** API paths (owner-only, behind existing owner auth). */
export const OPPORTUNITY_API = {
  list: "/api/owner/opportunities",
  summary: "/api/owner/opportunities/summary",
  action: "/api/owner/opportunities/action",
  restriction: "/api/owner/opportunities/restriction",
  settings: "/api/owner/opportunities/settings",
} as const;

export function isSettingsValid(s: unknown): s is OpportunitySettings {
  if (!s || typeof s !== "object") return false;
  const o = s as Record<string, unknown>;
  for (const k of Object.keys(SETTING_CHOICES) as (keyof typeof SETTING_CHOICES)[]) {
    if (!(SETTING_CHOICES[k] as readonly unknown[]).includes(o[k])) return false;
  }
  const en = o["enabled"] as Record<string, unknown> | undefined;
  if (!en) return false;
  return OPPORTUNITY_CATEGORIES.every((c) => typeof en[c] === "boolean");
}

export function filterOf(c: OpportunityCategory): OpportunityFilter {
  if (c === "returning" || c === "quote" || c === "maintenance") return c;
  return "other";
}

/**
 * Pure engine input (built by the Worker from D1 and by the demo store from sample data).
 * Dates are Georgia-local YYYY-MM-DD. The engine never reads storage and never invents a field.
 */
export interface EngineRecord {
  id: string;
  kind: "quote" | "partnership";
  status: string;
  name: string;
  phoneNorm: string;
  emailNorm: string;
  hasPhone: boolean;
  hasEmail: boolean;
  contactPreference?: "call" | "text" | "email";
  vehicle: string;
  followUpDate?: string;
  /** Completed service facts (null/undefined when not reliably recorded). */
  completedOn?: string;
  completedService?: string;
  completedAmountCents?: number | null;
  /** Quote facts: communicated_at local date and owner's communicated price. */
  quoteCommunicatedOn?: string;
  quoteAmountCents?: number | null;
  /** Explicit interests recorded by the customer on the form. */
  recurringInterest?: boolean;
  additionalVehicleInterest?: boolean;
  /** Future/active appointment facts for this record. */
  hasUpcomingAppointment: boolean;
  hasUpcomingMaintenanceAppointment: boolean;
  /** Any appointment saved on/after the reason's date (resolves compatible reasons). */
  appointmentOnOrAfter?: string;
  /** Partnership facts. */
  lastCompletedVisitOn?: string;
  hasUpcomingVisit?: boolean;
  partnershipEnded?: boolean;
  /** Owner-recorded promotional restriction. */
  restricted: boolean;
}

export interface EngineState {
  /** reason key -> persisted owner state */
  byKey: Record<string, { state: OpportunityState; untilDate?: string }>;
}

export interface EngineInput {
  today: string;
  records: EngineRecord[];
  state: EngineState;
  settings: OpportunitySettings;
  reviewLinkConfigured: boolean;
}
// buildOpportunities(input: EngineInput): OpportunityCard[]  -> src/shared/opportunities-engine.ts (pure, deterministic order)
