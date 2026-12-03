/**
 * Owner Business Manager data contract. The demo fills it from sample data and the website's
 * demo submissions; production replaces `inquirySource` with protected, server-backed data.
 */
export type InquiryStatus = "new" | "contacted" | "quoted" | "agreed" | "completed" | "closed";
export type InquiryFilter = "all" | "new" | "follow-up" | "closed";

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
  { id: "new", label: "New" },
  { id: "follow-up", label: "Awaiting follow-up" },
  { id: "closed", label: "Closed" },
];

export function matchesFilter(status: InquiryStatus, f: InquiryFilter): boolean {
  if (f === "all") return true;
  if (f === "new") return status === "new";
  if (f === "closed") return status === "completed" || status === "closed";
  return status === "contacted" || status === "quoted" || status === "agreed";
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
  origin: "sample" | "website-demo" | "live";
  /** Service completion details, when the owner recorded them. */
  completion?: Completion | null;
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
}

export interface PartnerInquiry extends InquiryBase {
  kind: "partnership";
  org: string;
  propertyType: string;
  arrangement: string;
  timeframe: string;
  interest: string;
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
