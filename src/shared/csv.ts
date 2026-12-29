/**
 * CSV export shared by the Worker (real records) and the demo (fictional records).
 * Every cell is quoted, and any cell a spreadsheet could read as a formula is neutralised
 * by a leading single quote (spreadsheet formula / CSV injection).
 */
import type { OwnerInquiryDto } from "./inquiry";
import { leadSourceLabel, stageLabel } from "./outbound";

export interface ExportRecord {
  reference: string;
  type: string;
  status: string;
  received: string;
  updated: string;
  name: string;
  organization: string;
  phone: string;
  email: string;
  location: string;
  vehicle: string;
  makeModel: string;
  requestedService: string;
  concern: string;
  preferredDate: string;
  customerNotes: string;
  ownerNotes: string;
  completedService: string;
  amountCharged: string;
  completedOn: string;
  completionNotes: string;
  addedBy: string;
  leadSource: string;
  followUp: string;
  stage: string;
  referredBy: string;
  contactPreference: string;
  zip: string;
  /** What the website showed the customer: a total in USD, or "To be confirmed" when not complete. */
  websiteEstimate: string;
  /** Where the visitor came from: utm tags, referring site or "direct". */
  cameFrom: string;
}

export const CSV_HEADERS: Record<keyof ExportRecord, string> = {
  reference: "Reference",
  type: "Type",
  status: "Status",
  received: "Received (UTC)",
  updated: "Last updated (UTC)",
  name: "Name",
  organization: "Organization",
  phone: "Phone",
  email: "Email",
  location: "Location",
  vehicle: "Vehicle type",
  makeModel: "Make and model",
  requestedService: "Requested service",
  concern: "Main concern",
  preferredDate: "Preferred date",
  customerNotes: "Customer notes",
  ownerNotes: "Private owner notes",
  completedService: "Service performed",
  amountCharged: "Amount charged (USD)",
  completedOn: "Completed on",
  completionNotes: "Completion notes",
  addedBy: "Added by",
  leadSource: "Lead source",
  followUp: "Follow-up date",
  stage: "Partnership stage",
  referredBy: "Referred by partnership (reference)",
  contactPreference: "Preferred contact",
  zip: "ZIP code",
  websiteEstimate: "Website estimate (USD)",
  cameFrom: "Came from",
};

export const ADDED_BY_LABEL = {
  website: "Website form",
  manual: "Owner (added manually)",
} as const;

/** "Referral" or "Other: flyer at the diner". */
export const leadSourceText = (id: string, note: string): string =>
  [leadSourceLabel(id), note].filter(Boolean).join(": ");

const FORMULA_START = /^[=+\-@\t\r\n]/;

/** One quoted, injection-safe CSV cell. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",");
}

export function exportHeaderRow(): string {
  return csvRow(Object.values(CSV_HEADERS));
}
export function exportRow(r: ExportRecord): string {
  return csvRow((Object.keys(CSV_HEADERS) as (keyof ExportRecord)[]).map((k) => r[k]));
}

const BOM = String.fromCharCode(0xfeff);

/** UTF-8 BOM (so Excel opens accented text correctly) + CRLF rows. */
export function toCsv(records: ExportRecord[]): string {
  return `${BOM}${[exportHeaderRow(), ...records.map(exportRow)].join("\r\n")}\r\n`;
}

export function formatAmount(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

const s = (v: unknown) => (typeof v === "string" ? v : "");

/** Worker records -> export row. Internal ids (submission id, tokens) are never included. */
export function dtoToExportRecord(d: OwnerInquiryDto): ExportRecord {
  const x = d.details;
  return {
    reference: d.id,
    type: d.kind === "quote" ? "Quote request" : "Partnership",
    status: d.status,
    received: d.receivedAt,
    updated: d.updatedAt,
    name: d.name,
    organization: s(x["org"]),
    phone: d.phone,
    email: d.email,
    location: d.location,
    vehicle: s(x["vehicle"]),
    makeModel: s(x["makeModel"]),
    requestedService: d.kind === "quote" ? s(x["service"]) : s(x["interest"]),
    concern: s(x["concern"]),
    preferredDate: s(x["date"]),
    customerNotes: s(x["notes"]),
    ownerNotes: d.note,
    completedService: d.completion?.service ?? "",
    amountCharged: formatAmount(d.completion?.amountCents ?? null),
    completedOn: d.completion?.completedOn ?? "",
    completionNotes: d.completion?.notes ?? "",
    addedBy: ADDED_BY_LABEL[d.origin],
    leadSource: leadSourceText(d.leadSource, d.leadSourceNote),
    followUp: d.followUpDate,
    stage: d.partner ? stageLabel(d.partner.effectiveStage) : "",
    referredBy: d.referredBy?.id ?? "",
    contactPreference: s(x["contactPreference"]),
    zip: s(x["zip"]),
    websiteEstimate: d.pricing
      ? d.pricing.totalCents !== null
        ? formatAmount(d.pricing.totalCents)
        : "To be confirmed"
      : "",
    cameFrom: s(x["source"]),
  };
}
