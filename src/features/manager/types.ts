/**
 * Owner Business Manager data contract. The demo fills it from sample data and the website's
 * demo submissions; production replaces `inquirySource` with protected, server-backed data.
 */
export type InquiryStatus = "new" | "contacted" | "quoted" | "agreed" | "completed" | "closed";
import type { PricingSnapshot } from "@/shared/pricing";
import type { LogEntry, PartnerStageId, ServiceDay } from "@/shared/outbound";

/**
 * "completed" = finished, service done. "closed" = closed WITHOUT completion (declined, no response...).
 * "finished" = both; it is not a chip but stays valid in the page address.
 */
export type InquiryFilter =
  "all" | "new" | "follow-up" | "due" | "arranged" | "completed" | "closed" | "finished" | "dated";

export const STATUS_LABELS: Record<InquiryStatus, string> = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quote provided",
  agreed: "Appointment agreed",
  completed: "Completed",
  closed: "Closed",
};
export const STATUS_ORDER: InquiryStatus[] = [
  "new",
  "contacted",
  "quoted",
  "agreed",
  "completed",
  "closed",
];

export const FILTERS: { id: InquiryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "New inquiries" },
  { id: "follow-up", label: "Needs a response" },
  { id: "due", label: "Follow-ups due" },
  { id: "arranged", label: "Appointment arranged" },
  { id: "completed", label: "Completed" },
  { id: "closed", label: "Closed" },
];

/** Valid in the page address (old links, "all scheduled follow-ups") but not a chip. */
export const HIDDEN_FILTERS: { id: InquiryFilter; label: string }[] = [
  { id: "dated", label: "All scheduled follow-ups" },
  { id: "finished", label: "Completed and closed" },
];

/** Where a record came from. */
export type OriginFilter = "all" | "website" | "manual";
export const ORIGIN_FILTERS: { id: OriginFilter; label: string }[] = [
  { id: "all", label: "Any source" },
  { id: "website", label: "Website" },
  { id: "manual", label: "Added by you" },
];

/** Status-only matching. "dated" and "due" depend on the follow-up date, so use matchesInquiryFilter for them. */
export function matchesFilter(status: InquiryStatus, f: InquiryFilter): boolean {
  if (f === "dated" || f === "due") return false;
  if (f === "all") return true;
  if (f === "new") return status === "new";
  if (f === "completed") return status === "completed";
  if (f === "closed") return status === "closed";
  if (f === "finished") return status === "completed" || status === "closed";
  // A confirmed appointment is not waiting on anything: it has its own list.
  if (f === "arranged") return status === "agreed";
  return status === "contacted" || status === "quoted";
}

/** Optional record of the work actually done (owner-entered after completion). */
export interface Completion {
  service: string;
  /** Amount actually charged, in cents. */
  amountCents: number | null;
  /** YYYY-MM-DD or "". */
  completedOn: string;
  notes: string;
}

/**
 * Full filter test: "dated" = still open and has a follow-up date; "due" = dated and the date is `today`
 * or earlier (`today` is YYYY-MM-DD in Georgia; callers without a date never match "due").
 */
export function matchesInquiryFilter(
  i: { status: InquiryStatus; followUpDate?: string },
  f: InquiryFilter,
  today = "",
): boolean {
  if (f === "due")
    return (
      !!i.followUpDate &&
      !!today &&
      i.followUpDate <= today &&
      i.status !== "completed" &&
      i.status !== "closed"
    );
  if (f === "dated") return !!i.followUpDate && i.status !== "completed" && i.status !== "closed";
  return matchesFilter(i.status, f);
}

export type KindFilter = "all" | "quote" | "partnership";
export const KIND_FILTERS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All types" },
  { id: "quote", label: "Quotes" },
  { id: "partnership", label: "Partnerships" },
];

interface InquiryBase {
  id: string;
  /** ISO timestamp the inquiry was received. */
  receivedAt: string;
  status: InquiryStatus;
  /** Owner's private note (never shown to the customer). */
  note: string;
  name: string;
  phone: string;
  email: string;
  location: string;
  notes: string;
  /** "sample" = fictional seed record; "website-demo" = created by a demo submission this visit. */
  origin: "sample" | "website-demo" | "manual-demo" | "live";
  /** Service completion details, when the owner recorded them. */
  completion?: Completion | null;
  /** Missing = website. "manual" = the owner added it by hand. */
  addedBy?: "website" | "manual";
  /** Fixed list id (src/shared/outbound.ts) or "". */
  leadSource?: string;
  leadSourceNote?: string;
  /** YYYY-MM-DD or "" (none). */
  followUpDate?: string;
  /** Customer records: the referring partnership (id; label is resolved for display). */
  partnerId?: string | null;
  partnerLabel?: string;
}

/** Partnership-only owner data. */
export interface PartnerExtras {
  /** Stored stage; null = never set (a default is displayed, see effectiveStage). */
  stage: PartnerStageId | null;
  /** Agreed arrangements (owner's text). */
  agreed: string;
  log: LogEntry[];
  serviceDays: ServiceDay[];
  /** Active quote-link code, or null. */
  linkCode: string | null;
}

export interface QuoteInquiry extends InquiryBase {
  kind: "quote";
  vehicle: string;
  makeModel: string;
  concern: string;
  service: string;
  condition: string;
  preferredDate: string;
  preferredTime: string;
  flexibleDates: boolean;
  recurring: boolean;
  /** Owner-added customer records may name an organization (e.g. a fleet). */
  org?: string;
  /** Website quote fields (absent on old or owner-added records). */
  serviceId?: string;
  /** Labels of the concerns the customer ticked. */
  concerns?: string[];
  /** Label of the customer's condition choice. */
  conditionLabel?: string;
  extraIds?: string[];
  city?: string;
  zip?: string;
  contactPreference?: "text" | "call" | "email";
  additionalVehicle?: boolean;
  /** Exactly what the customer saw (immutable). Null/absent for older and owner-added records. */
  pricing?: PricingSnapshot | null;
}

export interface PartnerInquiry extends InquiryBase {
  kind: "partnership";
  org: string;
  propertyType: string;
  arrangement: string;
  timeframe: string;
  interest: string;
  extras?: PartnerExtras;
}

export type Inquiry = QuoteInquiry | PartnerInquiry;

export interface OwnerNotification {
  id: string;
  inquiryId: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** What a submission supplies; the store assigns id, status, note and timestamp. */
export type NewInquiry = DistributiveOmit<Inquiry, "id" | "status" | "note" | "receivedAt">;
