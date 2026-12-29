/**
 * In-memory search / returning-customer matching / export for the DEMO store. Mirrors the
 * Worker's SQL behavior (worker/src/inquiries.ts) using the same shared normalizers.
 */
import {
  normalizeEmail,
  normalizeOrg,
  normalizePhone,
  searchGroups,
  type SearchGroup,
} from "@/shared/normalize";
import { ADDED_BY_LABEL, formatAmount, leadSourceText, type ExportRecord } from "@/shared/csv";
import { effectiveStage, stageLabel, summarizeActivity } from "@/shared/outbound";
import { todayInGeorgia, type MatchReason } from "@/shared/inquiry";
import {
  matchesInquiryFilter,
  type Inquiry,
  type InquiryFilter,
  type KindFilter,
  type OriginFilter,
} from "./types";

export const PAGE_SIZE = 25;

export interface SearchPage {
  inquiries: Inquiry[];
  total: number;
  hasMore: boolean;
  counts: Record<InquiryFilter, number>;
}

const orgOf = (i: Inquiry) => normalizeOrg(i.org ?? "");

function matchesGroup(i: Inquiry, g: SearchGroup): boolean {
  return (
    i.name.toLowerCase().includes(g.text) ||
    normalizeEmail(i.email).includes(g.text) ||
    i.id.toLowerCase().includes(g.text) ||
    i.id.toLowerCase().replace(/-/g, "").includes(g.text.replace(/-/g, "")) ||
    orgOf(i).includes(g.text) ||
    (g.phone !== null && normalizePhone(i.phone).includes(g.phone))
  );
}

export function matchesSearch(i: Inquiry, q: string): boolean {
  return searchGroups(q).every((g) => matchesGroup(i, g));
}

const byNewest = (a: Inquiry, b: Inquiry) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt);

/** What needs a reply comes first in the unfiltered list: New, and open records whose follow-up is due. */
const needsReply = (i: Inquiry, today: string): boolean =>
  i.status === "new" || matchesInquiryFilter(i, "due", today);

export function searchLocal(
  all: Inquiry[],
  p: {
    q: string;
    filter: InquiryFilter;
    kind: KindFilter;
    origin?: OriginFilter;
    /** YYYY-MM-DD (Georgia): what "due" means. Defaults to today in Georgia. */
    today?: string;
  },
  limit = PAGE_SIZE,
  offset = 0,
): SearchPage {
  const origin = p.origin ?? "all";
  const today = p.today ?? todayInGeorgia();
  const base = all
    .filter((i) => p.kind === "all" || i.kind === p.kind)
    .filter((i) => origin === "all" || (i.addedBy ?? "website") === origin)
    .filter((i) => matchesSearch(i, p.q))
    .sort(byNewest);
  const count = (f: InquiryFilter) => base.filter((i) => matchesInquiryFilter(i, f, today)).length;
  const counts = {
    all: base.length,
    new: count("new"),
    open: count("open"),
    "follow-up": count("follow-up"),
    due: count("due"),
    arranged: count("arranged"),
    completed: count("completed"),
    closed: count("closed"),
    finished: count("finished"),
    dated: count("dated"),
  };
  const matching = base
    .filter((i) => matchesInquiryFilter(i, p.filter, today))
    // Follow-ups are listed soonest first, everything else newest first.
    .sort(
      p.filter === "dated" || p.filter === "due"
        ? (a, b) => (a.followUpDate ?? "").localeCompare(b.followUpDate ?? "")
        : p.filter === "all"
          ? (a, b) => Number(needsReply(b, today)) - Number(needsReply(a, today))
          : () => 0,
    );
  const inquiries = matching.slice(offset, offset + limit);
  return {
    inquiries,
    total: matching.length,
    hasMore: offset + inquiries.length < matching.length,
    counts,
  };
}

export interface HistoryMatch {
  inquiry: Inquiry;
  matchedBy: MatchReason[];
}

/** Other inquiries with the same normalized phone or email (or, for partnerships, organization). Never name-only. */
export function findHistoryLocal(all: Inquiry[], me: Inquiry): HistoryMatch[] {
  const phone = normalizePhone(me.phone);
  const email = normalizeEmail(me.email);
  const org = orgOf(me);
  return all
    .filter((o) => o.id !== me.id)
    .map((o) => {
      const matchedBy: MatchReason[] = [];
      if (phone && normalizePhone(o.phone) === phone) matchedBy.push("phone");
      if (email && normalizeEmail(o.email) === email) matchedBy.push("email");
      if (me.kind === "partnership" && o.kind === "partnership" && org && orgOf(o) === org)
        matchedBy.push("organization");
      return { inquiry: o, matchedBy };
    })
    .filter((m) => m.matchedBy.length > 0)
    .sort((a, b) => byNewest(a.inquiry, b.inquiry))
    .slice(0, 20);
}

export function toExportRecord(i: Inquiry): ExportRecord {
  const q = i.kind === "quote" ? i : null;
  return {
    reference: i.id,
    type: i.kind === "quote" ? "Quote request" : "Partnership",
    status: i.status,
    received: i.receivedAt,
    updated: i.receivedAt,
    name: i.name,
    organization: i.org ?? "",
    phone: i.phone,
    email: i.email,
    location: i.location,
    vehicle: q?.vehicle ?? "",
    makeModel: q?.makeModel ?? "",
    requestedService: q ? q.service : i.kind === "partnership" ? i.interest : "",
    concern: q?.concern ?? "",
    preferredDate: q?.preferredDate ?? "",
    customerNotes: i.notes,
    ownerNotes: i.note,
    completedService: i.completion?.service ?? "",
    amountCharged: formatAmount(i.completion?.amountCents ?? null),
    completedOn: i.completion?.completedOn ?? "",
    completionNotes: i.completion?.notes ?? "",
    addedBy: ADDED_BY_LABEL[i.addedBy ?? "website"],
    leadSource: leadSourceText(i.leadSource ?? "", i.leadSourceNote ?? ""),
    followUp: i.followUpDate ?? "",
    stage:
      i.kind === "partnership" ? stageLabel(effectiveStage(i.extras?.stage ?? null, i.status)) : "",
    referredBy: i.kind === "quote" ? (i.partnerId ?? "") : "",
    contactPreference: q?.contactPreference ?? "",
    zip: q?.zip ?? "",
    websiteEstimate:
      q?.pricing && q.pricing.totalCents !== null
        ? formatAmount(q.pricing.totalCents)
        : q?.pricing
          ? "To be confirmed"
          : "",
    cameFrom: i.cameFrom ?? "",
  };
}

/** Customers tied to one partnership (demo twin of GET /api/owner/inquiries/:id/partner). */
export function partnerActivityLocal(all: Inquiry[], partnerId: string) {
  return summarizeActivity(
    all
      .filter((i) => i.kind === "quote" && i.partnerId === partnerId)
      .map((i) => ({
        id: i.id,
        name: i.name || i.org || "",
        status: i.status,
        receivedAt: i.receivedAt,
        completion: i.completion ?? null,
      })),
  );
}
