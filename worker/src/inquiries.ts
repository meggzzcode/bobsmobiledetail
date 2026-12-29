import { concernList, todayInGeorgia } from "../../src/shared/inquiry";
import type { PricingSnapshot } from "../../src/shared/pricing";
import {
  checkCompletionDate,
  checkPreferredDate,
  inquirySchema,
  pushSubscriptionSchema,
  type HistoryMatchDto,
  type InquiryStatusId,
  type InquiryInput,
  type MatchReason,
  type OwnerInquiryDto,
} from "../../src/shared/inquiry";
import { dtoToExportRecord, toCsv } from "../../src/shared/csv";
import {
  checkManualDates,
  checkServiceDays,
  effectiveStage,
  manualErrorFields,
  manualSchema,
  newPartnerCode,
  ownerPatchSchema,
  randomCode,
  statusForStage,
  summarizeActivity,
  type LogEntry,
  type ManualInput,
  type PartnerActivityDto,
  type PartnerStageId,
  type ServiceDay,
  MAX_LOG_ENTRIES,
  checkFollowUpDate,
} from "../../src/shared/outbound";
import {
  escapeLike,
  normalizeEmail,
  normalizeOrg,
  normalizePhone,
  searchGroups,
} from "../../src/shared/normalize";
import {
  cleanupForInquiry,
  hasActiveVisits,
  hasConfirmedAppointment,
  hasOpenAppointments,
  KEEP_SCHEDULED_SQL,
  purgeScheduling,
} from "./scheduling";
import { cleanupOpportunities, sweepOpportunityOrphans } from "./opportunities";
import {
  FILTER_STATUSES,
  FINISHED_STATUSES,
  isInquiryFilterId,
  statusesFor,
} from "../../src/shared/inquiry-filters";
import { effectiveRetention, envRetention } from "./settings";
import { purgePhotos } from "./photos";
import type { Env } from "./types";

/** Website records: Q-/P-XXXXXXXX. Owner-added records: QM-/PM-XXXXXXXX (see REF_RE). */
function newReference(kind: "quote" | "partnership", manual = false): string {
  return `${kind === "quote" ? "Q" : "P"}${manual ? "M" : ""}-${randomCode(8)}`;
}

export type ParseResult = { ok: true; value: InquiryInput } | { ok: false; fields: string[] };

export function parseInquiry(raw: unknown, now: Date = new Date()): ParseResult {
  const r = inquirySchema.safeParse(raw);
  if (!r.success) {
    // Report field names only — never echo submitted values.
    const fields = [...new Set(r.error.issues.map((i) => String(i.path[0] ?? "request")))];
    return { ok: false, fields };
  }
  if (r.data.kind === "quote") {
    const bad = checkPreferredDate(r.data.date, now);
    if (bad) return { ok: false, fields: ["date"] };
  }
  return { ok: true, value: r.data };
}

/** What the server derived for a quote (never taken from the browser): the service name and the snapshot. */
export interface QuoteDerived {
  serviceName: string;
  snapshot: PricingSnapshot | null;
}

function split(v: InquiryInput, derived?: QuoteDerived) {
  if (v.kind === "quote") {
    // partnerRef is resolved to partner_id by storeInquiry and is never kept in the stored details.
    // pricingVersion/estimateSeen are checked by checkQuotePricing and live on in the snapshot, not in details.
    const concerns = concernList(v);
    const chosen = v.serviceId && v.serviceId !== "help-me-choose" ? v.serviceId : "";
    const serviceText = v.serviceId
      ? chosen
        ? derived?.serviceName || v.service
        : "Help me choose"
      : v.service;
    const details: Record<string, string | boolean> = {
      vehicle: v.vehicle,
      concern: concerns[0] ?? "",
      ...(v.concerns ? { concerns: v.concerns.join(",") } : {}),
      ...(v.conditionChoice ? { conditionChoice: v.conditionChoice } : {}),
      makeModel: v.makeModel,
      service: serviceText,
      ...(v.serviceId ? { serviceId: v.serviceId } : {}),
      ...(v.extras?.length ? { extras: v.extras.join(",") } : {}),
      ...(v.street ? { street: v.street } : {}),
      ...(v.city ? { city: v.city } : {}),
      ...(v.zip ? { zip: v.zip } : {}),
      ...(v.contactPreference ? { contactPreference: v.contactPreference } : {}),
      ...(v.additionalVehicle !== undefined ? { additionalVehicle: v.additionalVehicle } : {}),
      ...(v.vehicle2 ? { vehicle2: v.vehicle2 } : {}),
      ...(v.makeModel2 ? { makeModel2: v.makeModel2 } : {}),
      ...(v.lastName ? { lastName: v.lastName } : {}),
      condition: v.condition,
      date: v.date,
      time: v.time,
      flexibleDates: v.flexibleDates,
      recurring: v.recurring,
      notes: v.notes,
      ...(v.source ? { source: v.source } : {}),
    };
    return {
      kind: v.kind,
      submissionId: v.submissionId,
      name: [v.firstName, v.lastName].filter(Boolean).join(" "),
      phone: v.phone,
      email: v.email,
      location:
        v.location ||
        [v.street, `${v.city ?? ""} ${v.zip ?? ""}`.trim()].filter(Boolean).join(", "),
      details,
      org: "",
      partnerRef: v.partnerRef ?? "",
      snapshot: derived?.snapshot ?? null,
    };
  }
  const { kind, submissionId, name, phone, email, location, ...details } = v;
  return {
    kind,
    submissionId,
    name,
    phone,
    email,
    location,
    details: details as Record<string, string>,
    org: details.org,
    partnerRef: "",
    snapshot: null as PricingSnapshot | null,
  };
}

/**
 * Replay comparison. The service NAME is server-derived for pricing-aware requests (serviceId present), so a
 * rename between a retry and the original must not turn an honest retry into a "conflict": it is ignored then.
 */
function sameDetails(stored: string, next: Record<string, string | boolean>): boolean {
  try {
    const a = { ...(JSON.parse(stored) as Record<string, unknown>) };
    const b: Record<string, unknown> = { ...next };
    if (a["serviceId"] !== undefined && b["serviceId"] !== undefined) {
      delete a["service"];
      delete b["service"];
    }
    // Where the visitor came from is not part of what they asked for: a resend after a reload still matches.
    delete a["source"];
    delete b["source"];
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** Stores the inquiry. A retry with the same submissionId returns the original reference. */
export async function storeInquiry(
  env: Env,
  v: InquiryInput,
  derived?: QuoteDerived,
): Promise<{ id: string; duplicate: boolean; conflict: boolean }> {
  const s = split(v, derived);
  const SEL =
    "SELECT id, kind, name, phone, email, location, details FROM inquiries WHERE submission_id = ?";
  type Stored = Pick<Row, "id" | "kind" | "name" | "phone" | "email" | "location" | "details">;
  /** A reused submission id with DIFFERENT content must never be silently treated as a retry. */
  const differs = (r: Stored) =>
    r.kind !== s.kind ||
    r.name !== s.name ||
    r.phone !== s.phone ||
    r.email !== s.email ||
    r.location !== s.location ||
    !sameDetails(r.details, s.details);
  const existing = await env.DB.prepare(SEL).bind(s.submissionId).first<Stored>();
  if (existing) return { id: existing.id, duplicate: true, conflict: differs(existing) };
  const id = newReference(s.kind);
  const now = new Date().toISOString();
  // A partner quote-link code resolves silently: an unknown or revoked code just means "no partner".
  let partnerId: string | null = null;
  if (s.partnerRef) {
    const hit = await env.DB.prepare(
      "SELECT id FROM inquiries WHERE partner_link_code = ? AND kind = 'partnership'",
    )
      .bind(s.partnerRef)
      .first<{ id: string }>();
    partnerId = hit?.id ?? null;
  }
  await env.DB.prepare(
    `INSERT OR IGNORE INTO inquiries
       (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at,
        phone_norm, email_norm, org_norm, partner_id, pricing_snapshot, pricing_version)
     VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      s.submissionId,
      s.kind,
      s.name,
      s.phone,
      s.email,
      s.location,
      JSON.stringify(s.details),
      now,
      now,
      normalizePhone(s.phone),
      normalizeEmail(s.email),
      normalizeOrg(s.org),
      partnerId,
      s.snapshot ? JSON.stringify(s.snapshot) : null,
      s.snapshot?.pricingVersion ?? null,
    )
    .run();
  // Re-read: if a concurrent retry won the race, return the stored row's reference.
  const row = await env.DB.prepare(SEL).bind(s.submissionId).first<Stored>();
  if (!row) throw new Error("store_failed");
  return { id: row.id, duplicate: row.id !== id, conflict: row.id !== id && differs(row) };
}

interface Row {
  id: string;
  kind: "quote" | "partnership";
  status: OwnerInquiryDto["status"];
  name: string;
  phone: string;
  email: string;
  location: string;
  details: string;
  owner_note: string;
  created_at: string;
  updated_at: string;
  completed_service: string | null;
  completed_amount_cents: number | null;
  completed_on: string | null;
  completion_notes: string | null;
  origin: "website" | "manual";
  lead_source: string;
  lead_source_note: string;
  follow_up_date: string | null;
  partner_stage: PartnerStageId | null;
  partner_arrangement: string;
  partner_log: string;
  partner_service_days: string;
  partner_link_code: string | null;
  partner_id: string | null;
  partner_label: string | null;
  pricing_snapshot: string | null;
}
const COLS =
  "id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, completed_service, completed_amount_cents, completed_on, completion_notes, " +
  "origin, lead_source, lead_source_note, follow_up_date, partner_stage, partner_arrangement, partner_log, partner_service_days, partner_link_code, partner_id, pricing_snapshot, " +
  "(SELECT COALESCE(NULLIF(json_extract(p.details, '$.org'), ''), p.name) FROM inquiries p WHERE p.id = inquiries.partner_id) AS partner_label";

function jsonList<T>(s: string): T[] {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

function parseSnapshot(s: string | null): PricingSnapshot | null {
  if (!s) return null;
  try {
    const v = JSON.parse(s) as PricingSnapshot;
    return v && typeof v === "object" && v.v === 1 ? v : null;
  } catch {
    return null;
  }
}

function toDto(r: Row): OwnerInquiryDto {
  let details: OwnerInquiryDto["details"] = {};
  try {
    details = JSON.parse(r.details);
  } catch {
    /* corrupt details are shown empty rather than failing the list */
  }
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    note: r.owner_note,
    receivedAt: r.created_at,
    updatedAt: r.updated_at,
    name: r.name,
    phone: r.phone,
    email: r.email,
    location: r.location,
    details,
    completion:
      r.completed_service ||
      r.completed_amount_cents !== null ||
      r.completed_on ||
      r.completion_notes
        ? {
            service: r.completed_service ?? "",
            amountCents: r.completed_amount_cents,
            completedOn: r.completed_on ?? "",
            notes: r.completion_notes ?? "",
          }
        : null,
    pricing: r.kind === "quote" ? parseSnapshot(r.pricing_snapshot) : null,
    origin: r.origin,
    leadSource: r.lead_source,
    leadSourceNote: r.lead_source_note,
    followUpDate: r.follow_up_date ?? "",
    referredBy:
      r.kind === "quote" && r.partner_id
        ? { id: r.partner_id, label: r.partner_label ?? "" }
        : null,
    partner:
      r.kind === "partnership"
        ? {
            stage: r.partner_stage,
            effectiveStage: effectiveStage(r.partner_stage, r.status),
            linkCode: r.partner_link_code,
            arrangement: r.partner_arrangement,
            log: jsonList<LogEntry>(r.partner_log),
            serviceDays: jsonList<ServiceDay>(r.partner_service_days),
          }
        : null,
  };
}

export async function listInquiries(
  env: Env,
  filter: string | null,
  today: string | null = null,
): Promise<OwnerInquiryDto[]> {
  const statuses = statusesFor(filter);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(today ?? "") ? (today as string) : todayInGeorgia();
  const clause = statuses
    ? `status IN (${statuses.map(() => "?").join(",")})`
    : filter === "due"
      ? DUE_SQL
      : filter === "dated"
        ? DATED_SQL
        : "";
  const dated = filter === "due" || filter === "dated";
  const res = await env.DB.prepare(
    `SELECT ${COLS} FROM inquiries ${clause ? `WHERE ${clause}` : ""} ORDER BY ${dated ? "follow_up_date ASC, " : ""}created_at DESC LIMIT 200`,
  )
    .bind(...(statuses ?? []), ...(filter === "due" ? [day] : []))
    .all<Row>();
  return (res.results ?? []).map(toDto);
}

export const MAX_PAGE = 100;
export const DEFAULT_PAGE = 25;

export interface SearchOpts {
  filter: string | null;
  kind: string | null;
  /** "website" or "manual" (anything else = both). */
  origin?: string | null;
  q: string | null;
  limit: number;
  offset: number;
  /** YYYY-MM-DD in Georgia: what "due" means (follow-up date on or before it). Defaults to the server's date. */
  today?: string | null;
}
export interface SearchResult {
  inquiries: OwnerInquiryDto[];
  /** Records matching the search + kind + status filter. */
  total: number;
  hasMore: boolean;
  /** Counts per status chip for the current search + kind (ignores the status chip itself). */
  counts: {
    all: number;
    new: number;
    open: number;
    "follow-up": number;
    /** Status agreed (an appointment is arranged). */
    arranged: number;
    completed: number;
    /** Status "closed" only. */
    closed: number;
    /** completed + closed (the old meaning of "closed"). */
    finished: number;
    /** Open records that have a follow-up date. */
    dated: number;
    /** Open records whose follow-up date is today or earlier (Manager Home "Follow-ups due"). */
    due: number;
  };
}

/**
 * Records whose follow-up date is a live reminder (SQL twin of `reminderLive`): open ones, plus completed ones
 * dated on or after the job ("next wash"). Closed records never nag.
 */
const DATED_SQL = `follow_up_date IS NOT NULL AND (status NOT IN (${FINISHED_STATUSES.map((x) => `'${x}'`).join(",")}) OR (status = 'completed' AND completed_on IS NOT NULL AND follow_up_date >= completed_on))`;

/** Due = dated, date reached, and not paused by an agreed appointment (remindersPaused in shared filters). */
const DUE_SQL = `${DATED_SQL} AND follow_up_date <= ? AND NOT (kind = 'quote' AND status = 'agreed')`;

const LIKE_FIELDS = ["name", "email_norm", "id", "org_norm"];

/** Parameterized WHERE for search text + kind. Every value is bound; LIKE wildcards are escaped. */
function searchWhere(
  q: string | null,
  kind: string | null,
  origin: string | null = null,
): { sql: string; binds: unknown[] } {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (kind === "quote" || kind === "partnership") {
    clauses.push("kind = ?");
    binds.push(kind);
  }
  if (origin === "website" || origin === "manual") {
    clauses.push("origin = ?");
    binds.push(origin);
  }
  for (const g of searchGroups(q ?? "")) {
    const ors = LIKE_FIELDS.map((f) => `${f} LIKE ? ESCAPE '\\'`);
    binds.push(...LIKE_FIELDS.map(() => `%${escapeLike(g.text)}%`));
    // a reference typed without its hyphen ("q1042") still finds Q-1042
    ors.push("REPLACE(id, '-', '') LIKE ? ESCAPE '\\'");
    binds.push(`%${escapeLike(g.text.replace(/-/g, ""))}%`);
    if (g.phone) {
      ors.push("phone_norm LIKE ? ESCAPE '\\'");
      binds.push(`%${escapeLike(g.phone)}%`);
    }
    clauses.push(`(${ors.join(" OR ")})`);
  }
  return { sql: clauses.join(" AND "), binds };
}

/** Owner search over ALL stored inquiries (not just the most recent 200), paginated. */
export async function searchInquiries(env: Env, o: SearchOpts): Promise<SearchResult> {
  if (o.filter && o.filter !== "all" && !isInquiryFilterId(o.filter)) {
    return {
      inquiries: [],
      total: 0,
      hasMore: false,
      counts: {
        all: 0,
        new: 0,
        open: 0,
        "follow-up": 0,
        arranged: 0,
        completed: 0,
        closed: 0,
        finished: 0,
        dated: 0,
        due: 0,
      },
    };
  }
  const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(o.limit) || DEFAULT_PAGE));
  const offset = Math.max(0, Math.floor(o.offset) || 0);
  const base = searchWhere(o.q, o.kind, o.origin ?? null);
  const baseWhere = base.sql ? `WHERE ${base.sql}` : "";
  const grouped = await env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM inquiries ${baseWhere} GROUP BY status`,
  )
    .bind(...base.binds)
    .all<{ status: string; n: number }>();
  const by: Record<string, number> = {};
  for (const r of grouped.results ?? []) by[r.status] = r.n;
  const sum = (ss: readonly string[]) => ss.reduce((a, x) => a + (by[x] ?? 0), 0);
  const datedRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM inquiries WHERE ${[base.sql, DATED_SQL].filter(Boolean).join(" AND ")}`,
  )
    .bind(...base.binds)
    .first<{ n: number }>();
  const today = /^\d{4}-\d{2}-\d{2}$/.test(o.today ?? "") ? (o.today as string) : todayInGeorgia();
  const dueRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM inquiries WHERE ${[base.sql, DUE_SQL].filter(Boolean).join(" AND ")}`,
  )
    .bind(...base.binds, today)
    .first<{ n: number }>();
  const counts = {
    all: sum(Object.keys(by)),
    new: sum(FILTER_STATUSES["new"]!),
    open: sum(FILTER_STATUSES["open"]!),
    "follow-up": sum(FILTER_STATUSES["follow-up"]!),
    arranged: sum(FILTER_STATUSES["arranged"]!),
    completed: sum(FILTER_STATUSES["completed"]!),
    closed: sum(FILTER_STATUSES["closed"]!),
    finished: sum(FILTER_STATUSES["finished"]!),
    dated: datedRow?.n ?? 0,
    due: dueRow?.n ?? 0,
  };
  const due = o.filter === "due";
  const dated = o.filter === "dated" || due;
  const statuses = o.filter && !dated ? statusesFor(o.filter) : undefined;
  const total = due ? counts.due : dated ? counts.dated : statuses ? sum(statuses) : counts.all;
  const clauses = [
    base.sql,
    statuses ? `status IN (${statuses.map(() => "?").join(",")})` : "",
    due ? DUE_SQL : dated ? DATED_SQL : "",
  ]
    .filter(Boolean)
    .join(" AND ");
  // The unfiltered list puts what needs a reply first (New, and open records whose follow-up is due), then by date.
  const needsReply = !statuses && !dated;
  const res = await env.DB.prepare(
    `SELECT ${COLS} FROM inquiries ${clauses ? `WHERE ${clauses}` : ""}
     ORDER BY ${dated ? "follow_up_date ASC, " : ""}${
       needsReply ? `(CASE WHEN status = 'new' OR (${DUE_SQL}) THEN 0 ELSE 1 END) ASC, ` : ""
     }created_at DESC, id DESC LIMIT ? OFFSET ?`,
  )
    .bind(
      ...base.binds,
      ...(statuses ?? []),
      ...(due ? [today] : []),
      ...(needsReply ? [today] : []),
      limit,
      offset,
    )
    .all<Row>();
  const inquiries = (res.results ?? []).map(toDto);
  return { inquiries, total, hasMore: offset + inquiries.length < total, counts };
}

const MAX_HISTORY = 20;

/**
 * Possible returning customer: OTHER inquiries sharing the same normalized phone or email
 * (and, for partnerships, the same normalized organization). Never matches on name alone.
 */
export async function findHistory(env: Env, id: string): Promise<HistoryMatchDto[] | null> {
  const me = await env.DB.prepare(
    "SELECT kind, phone_norm, email_norm, org_norm FROM inquiries WHERE id = ?",
  )
    .bind(id)
    .first<{ kind: string; phone_norm: string; email_norm: string; org_norm: string }>();
  if (!me) return null;
  const ors: string[] = [];
  const binds: unknown[] = [];
  if (me.phone_norm) {
    ors.push("phone_norm = ?");
    binds.push(me.phone_norm);
  }
  if (me.email_norm) {
    ors.push("email_norm = ?");
    binds.push(me.email_norm);
  }
  if (me.kind === "partnership" && me.org_norm) {
    ors.push("(kind = 'partnership' AND org_norm = ?)");
    binds.push(me.org_norm);
  }
  if (!ors.length) return [];
  const res = await env.DB.prepare(
    `SELECT ${COLS}, phone_norm, email_norm, org_norm FROM inquiries
     WHERE id != ? AND (${ors.join(" OR ")}) ORDER BY created_at DESC, id DESC LIMIT ${MAX_HISTORY}`,
  )
    .bind(id, ...binds)
    .all<Row & { phone_norm: string; email_norm: string; org_norm: string }>();
  return (res.results ?? []).map((r) => {
    const matchedBy: MatchReason[] = [];
    if (me.phone_norm && r.phone_norm === me.phone_norm) matchedBy.push("phone");
    if (me.email_norm && r.email_norm === me.email_norm) matchedBy.push("email");
    if (
      me.kind === "partnership" &&
      r.kind === "partnership" &&
      me.org_norm &&
      r.org_norm === me.org_norm
    )
      matchedBy.push("organization");
    return { inquiry: toDto(r), matchedBy };
  });
}

export async function getInquiry(env: Env, id: string): Promise<OwnerInquiryDto | null> {
  const r = await env.DB.prepare(`SELECT ${COLS} FROM inquiries WHERE id = ?`)
    .bind(id)
    .first<Row>();
  return r ? toDto(r) : null;
}

export async function summary(env: Env) {
  const res = await env.DB.prepare(
    "SELECT status, COUNT(*) AS n FROM inquiries GROUP BY status",
  ).all<{
    status: string;
    n: number;
  }>();
  const by: Record<string, number> = {};
  for (const r of res.results ?? []) by[r.status] = r.n;
  const n = (s: string) => by[s] ?? 0;
  return {
    new: n("new"),
    followUp: n("contacted") + n("quoted"),
    arranged: n("agreed"),
    /** Legacy meaning kept for old callers: completed + closed (same as `finished`). */
    closed: n("completed") + n("closed"),
    completed: n("completed"),
    finished: n("completed") + n("closed"),
    total: Object.values(by).reduce((a, b) => a + b, 0),
  };
}

export async function patchInquiry(
  env: Env,
  id: string,
  raw: unknown,
  now: Date = new Date(),
): Promise<
  | OwnerInquiryDto
  | null
  | "invalid"
  | "blocked"
  | "needs_appointment"
  | "needs_quote"
  | "needs_price"
> {
  const p = ownerPatchSchema.safeParse(raw);
  if (!p.success) return "invalid";
  const d = p.data;
  const cur = await env.DB.prepare(
    "SELECT kind, status, partner_log, completed_amount_cents FROM inquiries WHERE id = ?",
  )
    .bind(id)
    .first<{
      kind: "quote" | "partnership";
      status: InquiryStatusId;
      partner_log: string;
      completed_amount_cents: number | null;
    }>();
  if (!cur) return null;
  const isPartner = cur.kind === "partnership";
  // Partnership-only and customer-only fields are refused on the wrong kind of record.
  if (
    !isPartner &&
    (d.partnerStage !== undefined ||
      d.arrangement !== undefined ||
      d.addNote !== undefined ||
      d.deleteNote !== undefined ||
      d.serviceDays !== undefined)
  )
    return "invalid";
  if (isPartner && d.partnerId !== undefined) return "invalid";

  // Status and schedule never contradict each other (server-side, whatever the client sends). For a customer:
  //  - Appointment agreed means an appointment exists: it needs a requested/confirmed one linked to this record;
  //  - while such an appointment exists the record is not moved to any other status by hand (finish or cancel the
  //    appointment first: that is what updates the status correctly);
  //  - Completed WITHOUT an appointment stays possible (work that was never scheduled), as does every move on a
  //    record with no open appointment (no pipeline is forced);
  //  - a record that is ALREADY agreed without an appointment (older data) can keep its status; it is not rewritten.
  if (!isPartner && d.status !== undefined && d.status !== cur.status) {
    if (d.status === "agreed") {
      if (!(await hasConfirmedAppointment(env, id))) return "needs_appointment";
    } else if (d.status === "quoted" && cur.status !== "agreed") {
      // "Price given" never sits beside "No price yet": the price the customer was given must be recorded.
      const q = await env.DB.prepare(
        "SELECT 1 AS ok FROM quotes WHERE inquiry_id = ? AND status = 'communicated' LIMIT 1",
      )
        .bind(id)
        .first();
      if (!q) return "needs_quote";
    } else if (
      ((d.status === "completed" || d.status === "closed") &&
        (await hasOpenAppointments(env, id))) ||
      (cur.status === "agreed" && (await hasConfirmedAppointment(env, id)))
    )
      return "blocked";
  }

  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown) => {
    sets.push(`${col} = ?`);
    vals.push(v);
  };
  // A newly chosen stage moves the status along (see statusForStage) unless a status is also given.
  const status =
    d.status ?? (d.partnerStage ? statusForStage(d.partnerStage, cur.status) : undefined);
  // A completed customer job always has a price (it is what their receipt shows): completing needs one, and an
  // edit cannot take it away.
  if (!isPartner && (status ?? cur.status) === "completed") {
    const amount = d.completion === undefined ? undefined : (d.completion?.amount ?? null);
    const kept = cur.completed_amount_cents !== null;
    if (cur.status !== "completed" ? amount == null && !kept : amount === null && kept)
      return "needs_price";
  }
  if (status !== undefined) set("status", status);
  if (d.note !== undefined) set("owner_note", d.note);
  if (d.completion !== undefined) {
    // Completion details only belong to a Completed inquiry (now, or in this same update).
    if ((status ?? cur.status) !== "completed") return "invalid";
    const c = d.completion;
    if (c && checkCompletionDate(c.completedOn, now)) return "invalid";
    const empty = !c || (!c.service && c.amount === null && !c.completedOn && !c.notes);
    set("completed_service", empty ? null : c.service || null);
    set("completed_amount_cents", empty || c.amount === null ? null : Math.round(c.amount * 100));
    set("completed_on", empty ? null : c.completedOn || null);
    set("completion_notes", empty ? null : c.notes || null);
  }
  if (d.followUpDate !== undefined) {
    if (d.followUpDate && checkFollowUpDate(d.followUpDate, now)) return "invalid";
    set("follow_up_date", d.followUpDate || null);
  }
  if (d.leadSource !== undefined) set("lead_source", d.leadSource);
  if (d.leadSourceNote !== undefined) set("lead_source_note", d.leadSourceNote);
  if (d.partnerStage !== undefined) set("partner_stage", d.partnerStage);
  if (d.arrangement !== undefined) set("partner_arrangement", d.arrangement);
  if (d.addNote !== undefined || d.deleteNote !== undefined) {
    let log = jsonList<LogEntry>(cur.partner_log);
    if (d.deleteNote !== undefined) log = log.filter((e) => e.at !== d.deleteNote);
    if (d.addNote !== undefined) {
      if (log.length >= MAX_LOG_ENTRIES) return "invalid";
      // `at` doubles as the note's key for deletion, so keep it unique even for notes added in the same millisecond.
      let t = now.getTime();
      while (log.some((e) => e.at === new Date(t).toISOString())) t += 1;
      log.push({ at: new Date(t).toISOString(), text: d.addNote });
    }
    set("partner_log", JSON.stringify(log));
  }
  if (d.serviceDays !== undefined) {
    if (!checkServiceDays(d.serviceDays, now)) return "invalid";
    set(
      "partner_service_days",
      JSON.stringify([...d.serviceDays].sort((a, b) => (a.date < b.date ? 1 : -1))),
    );
  }
  if (d.partnerId !== undefined) {
    if (d.partnerId !== null) {
      // Must point at an existing PARTNERSHIP record (never at a customer record or at nothing).
      const target = await env.DB.prepare("SELECT kind FROM inquiries WHERE id = ?")
        .bind(d.partnerId)
        .first<{ kind: string }>();
      if (target?.kind !== "partnership") return "invalid";
    }
    set("partner_id", d.partnerId);
  }
  set("updated_at", now.toISOString());
  const res = await env.DB.prepare(`UPDATE inquiries SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...vals, id)
    .run();
  if (!res.meta?.changes) return null;
  return getInquiry(env, id);
}

export type CreateResult =
  { ok: true; inquiry: OwnerInquiryDto; duplicate: boolean } | { ok: false; fields: string[] };

/**
 * Owner-only: records a lead the owner found or talked to outside the website (no Turnstile; the
 * caller has already been authenticated as owner). Starts as "Contacted" so it never inflates the
 * New count. Writes an audit row with the reference and kind only.
 */
export async function createManual(
  env: Env,
  raw: unknown,
  now: Date = new Date(),
): Promise<CreateResult> {
  const r = manualSchema.safeParse(raw);
  if (!r.success) return { ok: false, fields: manualErrorFields(r.error) };
  const v: ManualInput = r.data;
  const bad = checkManualDates(v, now);
  if (bad.length) return { ok: false, fields: bad };
  const dup = await env.DB.prepare("SELECT id FROM inquiries WHERE submission_id = ?")
    .bind(v.submissionId)
    .first<{ id: string }>();
  if (dup) {
    const existing = await getInquiry(env, dup.id);
    if (existing) return { ok: true, inquiry: existing, duplicate: true };
  }
  let partnerId: string | null = null;
  if (v.kind === "quote" && v.partnerId) {
    const t = await env.DB.prepare("SELECT kind FROM inquiries WHERE id = ?")
      .bind(v.partnerId)
      .first<{ kind: string }>();
    if (t?.kind !== "partnership") return { ok: false, fields: ["partnerId"] };
    partnerId = v.partnerId;
  }
  const id = newReference(v.kind, true);
  const at = now.toISOString();
  const details =
    v.kind === "quote"
      ? { ...(v.vehicle ? { makeModel: v.vehicle } : {}), ...(v.org ? { org: v.org } : {}) }
      : { org: v.org };
  await env.DB.prepare(
    `INSERT INTO inquiries
       (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at,
        phone_norm, email_norm, org_norm, origin, lead_source, lead_source_note, follow_up_date, partner_stage, partner_id)
     VALUES (?, ?, ?, 'contacted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      v.submissionId,
      v.kind,
      v.name,
      v.phone,
      v.email,
      v.location,
      JSON.stringify(details),
      v.note,
      at,
      at,
      normalizePhone(v.phone),
      normalizeEmail(v.email),
      normalizeOrg(v.org),
      v.leadSource,
      v.leadSourceNote,
      v.followUpDate || null,
      v.kind === "partnership" ? v.stage : null,
      partnerId,
    )
    .run();
  await audit(env, "create_inquiry", id, `${v.kind}/manual`, now);
  const inquiry = await getInquiry(env, id);
  if (!inquiry) throw new Error("store_failed");
  return { ok: true, inquiry, duplicate: false };
}

/** Owner-only: create/replace ("generate") or remove ("revoke") a partnership's public quote-link code. */
export async function setLinkCode(
  env: Env,
  id: string,
  action: "generate" | "revoke",
  now: Date = new Date(),
): Promise<OwnerInquiryDto | null | "invalid"> {
  const row = await env.DB.prepare("SELECT kind FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ kind: string }>();
  if (!row) return null;
  if (row.kind !== "partnership") return "invalid";
  if (action === "revoke") {
    await env.DB.prepare(
      "UPDATE inquiries SET partner_link_code = NULL, updated_at = ? WHERE id = ?",
    )
      .bind(now.toISOString(), id)
      .run();
  } else {
    for (let attempt = 0; ; attempt++) {
      try {
        await env.DB.prepare(
          "UPDATE inquiries SET partner_link_code = ?, updated_at = ? WHERE id = ?",
        )
          .bind(newPartnerCode(), now.toISOString(), id)
          .run();
        break;
      } catch (e) {
        if (attempt >= 3) throw e; // a unique-index collision is astronomically unlikely
      }
    }
  }
  await audit(env, "partner_link_code", id, action === "generate" ? "generated" : "revoked", now);
  return getInquiry(env, id);
}

const MAX_ACTIVITY = 50;

/** Customers tied to one partnership. Revenue = ACTUAL amounts on COMPLETED inquiries only. */
export async function partnerActivity(env: Env, id: string): Promise<PartnerActivityDto | null> {
  const me = await env.DB.prepare("SELECT kind FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ kind: string }>();
  if (me?.kind !== "partnership") return null;
  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS n,
            COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS done,
            COALESCE(SUM(CASE WHEN status = 'completed' AND completed_amount_cents IS NOT NULL
                              THEN completed_amount_cents ELSE 0 END), 0) AS revenue
       FROM inquiries WHERE partner_id = ?`,
  )
    .bind(id)
    .first<{ n: number; done: number; revenue: number }>();
  const res = await env.DB.prepare(
    `SELECT ${COLS} FROM inquiries WHERE partner_id = ? ORDER BY created_at DESC, id DESC LIMIT ${MAX_ACTIVITY}`,
  )
    .bind(id)
    .all<Row>();
  const rows = (res.results ?? []).map(toDto);
  return {
    ...summarizeActivity(rows, MAX_ACTIVITY),
    associatedCount: totals?.n ?? 0,
    completedCount: totals?.done ?? 0,
    revenueCents: totals?.revenue ?? 0,
  };
}

/** Audit rows hold no customer data: only action, opaque reference and a non-personal note. */
export async function audit(
  env: Env,
  action:
    | "delete_inquiry"
    | "export_csv"
    | "create_inquiry"
    | "partner_link_code"
    | "update_settings"
    | "visit_create"
    | "visit_confirm"
    | "visit_close"
    | "visit_cancel"
    | "community_activate"
    | "quote_save"
    | "quote_communicate",
  ref: string,
  detail: string,
  now: Date = new Date(),
): Promise<void> {
  await env.DB.prepare("INSERT INTO audit_log (at, action, ref, detail) VALUES (?, ?, ?, ?)")
    .bind(now.toISOString(), action, ref, detail)
    .run();
}

/** Raw delete (used by retention too). Manual owner deletion goes through `deleteInquiryAudited`. */
export async function deleteInquiry(env: Env, id: string): Promise<boolean> {
  // ONE atomic batch (D1 runs a batch in a single transaction): either the record and everything that hangs off
  // it go together, or nothing changes. Cascade (docs/AUDIT-BACKEND.md "Deletion cascade"):
  //   deleted:  the inquiry; its appointments; a partnership's visits and their appointments; its quote drafts;
  //             its notification-log rows.
  //   KEPT:     every OTHER inquiry (a returning customer's other records are untouched; there is no separate
  //             customer table), whose `partner_id` is only cleared when the partnership itself is deleted.
  const stmts = [
    env.DB.prepare("DELETE FROM appointments WHERE inquiry_id = ?").bind(id),
    env.DB.prepare(
      "DELETE FROM appointments WHERE visit_id IN (SELECT id FROM visits WHERE partner_id = ?)",
    ).bind(id),
    env.DB.prepare("DELETE FROM visits WHERE partner_id = ?").bind(id),
    env.DB.prepare("DELETE FROM quotes WHERE inquiry_id = ?").bind(id),
    // Opportunity decisions and the promotional restriction go with the record (no orphans).
    env.DB.prepare("DELETE FROM opportunity_state WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM opportunity_restriction WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM memberships WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM receipt_links WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM referral_codes WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM referrals WHERE friend_id = ?1 OR referrer_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM text_nudges WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("UPDATE inquiries SET partner_id = NULL WHERE partner_id = ?").bind(id),
    env.DB.prepare("DELETE FROM inquiry_photos WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM notification_log WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM inquiries WHERE id = ?").bind(id),
  ];
  try {
    const out = await env.DB.batch(stmts);
    return !!out[out.length - 1]?.meta?.changes;
  } catch (e) {
    // A database older than 0006/0007 has no scheduling/quote tables (retention can run before a migration).
    if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e;
    await cleanupForInquiry(env, id).catch(noSchedulingTables);
    await env.DB.prepare("DELETE FROM quotes WHERE inquiry_id = ?")
      .bind(id)
      .run()
      .catch(noSchedulingTables);
    await cleanupOpportunities(env, id).catch(noSchedulingTables);
    for (const sql of [
      "DELETE FROM receipt_links WHERE inquiry_id = ?1",
      "DELETE FROM referral_codes WHERE inquiry_id = ?1",
      "DELETE FROM referrals WHERE friend_id = ?1 OR referrer_id = ?1",
      "DELETE FROM text_nudges WHERE inquiry_id = ?1",
    ])
      await env.DB.prepare(sql).bind(id).run().catch(noSchedulingTables);
    await env.DB.prepare("DELETE FROM inquiry_photos WHERE inquiry_id = ?")
      .bind(id)
      .run()
      .catch(noSchedulingTables);
    await env.DB.prepare("UPDATE inquiries SET partner_id = NULL WHERE partner_id = ?")
      .bind(id)
      .run();
    const res = await env.DB.prepare("DELETE FROM inquiries WHERE id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM notification_log WHERE inquiry_id = ?").bind(id).run();
    return !!res.meta?.changes;
  }
}

/** Manual, owner-initiated permanent deletion with an audit entry (reference + kind/status only). */
export async function deleteInquiryAudited(env: Env, id: string): Promise<boolean | "blocked"> {
  const row = await env.DB.prepare("SELECT kind, status FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ kind: string; status: string }>();
  if (!row) return false;
  // A partnership with proposed/confirmed visits has residents depending on it: close or cancel them first.
  if (row.kind === "partnership" && (await hasActiveVisits(env, id))) return "blocked";
  // A customer with an upcoming appointment is not deleted: the appointment would vanish with the record.
  // (Finished appointments are history and go with the record, as the confirmation in the app explains.)
  if (row.kind === "quote" && (await hasOpenAppointments(env, id))) return "blocked";
  const ok = await deleteInquiry(env, id);
  if (ok) await audit(env, "delete_inquiry", id, `${row.kind}/${row.status}`);
  return ok;
}

const EXPORT_BATCH = 500;
const EXPORT_MAX_ROWS = 50_000;

/** CSV of every inquiry + service history, newest first. Internal ids and tokens are never selected. */
export async function exportCsv(env: Env): Promise<{ csv: string; rows: number }> {
  const out = [];
  for (let off = 0; off < EXPORT_MAX_ROWS; off += EXPORT_BATCH) {
    const res = await env.DB.prepare(
      `SELECT ${COLS} FROM inquiries ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    )
      .bind(EXPORT_BATCH, off)
      .all<Row>();
    const rows = res.results ?? [];
    out.push(...rows.map((r) => dtoToExportRecord(toDto(r))));
    if (rows.length < EXPORT_BATCH) break;
  }
  return { csv: toCsv(out), rows: out.length };
}

export async function saveSubscription(
  env: Env,
  raw: unknown,
  ownerEmail: string,
): Promise<boolean> {
  const p = pushSubscriptionSchema.safeParse(raw);
  if (!p.success) return false;
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth, owner_email, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth,
       owner_email = excluded.owner_email, failure_count = 0`,
  )
    .bind(
      p.data.endpoint,
      p.data.keys.p256dh,
      p.data.keys.auth,
      ownerEmail,
      new Date().toISOString(),
    )
    .run();
  return true;
}

export async function removeSubscription(env: Env, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string") return;
  await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(endpoint).run();
}

/** A database older than migration 0006 has no scheduling tables; that is fine for cleanup. */
function noSchedulingTables(e: unknown): void {
  if (!/no such table/i.test(String((e as Error)?.message ?? e))) throw e;
}

export type RetentionMode = "days" | "indefinite";
/** Retention policy from the ENVIRONMENT only (the default while the owner has saved no setting). */
export function retentionPolicy(env: Env): { mode: RetentionMode; days: number } {
  return envRetention(env);
}

/**
 * Scheduled cleanup.
 *  - Inquiries: "days" mode deletes completed/closed ones older than RETENTION_DAYS (unchanged).
 *    "indefinite" mode (owner-approved policy only) never expires inquiries automatically.
 *  - Always, in every mode: expired login sessions and stale rate-limit rows.
 */
export async function purgeExpired(env: Env, now: Date = new Date()): Promise<void> {
  const { mode, days } = await effectiveRetention(env);
  if (mode === "days") {
    const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
    const sel = (extra: string) =>
      env.DB.prepare(
        `SELECT id FROM inquiries WHERE status IN ('completed','closed') AND updated_at < ?${extra}`,
      )
        .bind(cutoff)
        .all<{ id: string }>();
    // Records that still matter to the schedule are never aged out (a database older than 0006 has no
    // scheduling tables, so fall back to the plain rule there).
    const old = await sel(` AND ${KEEP_SCHEDULED_SQL}`).catch(() => sel(""));
    for (const r of old.results ?? []) await deleteInquiry(env, r.id);
    await purgeScheduling(env, now.toISOString(), cutoff).catch(noSchedulingTables);
  } else {
    await purgeScheduling(env, now.toISOString(), null).catch(noSchedulingTables);
  }
  await sweepOpportunityOrphans(env).catch(noSchedulingTables);
  const sec = Math.floor(now.getTime() / 1000);
  await purgePhotos(env, sec).catch(noSchedulingTables);
  await env.DB.prepare("DELETE FROM rate_events WHERE at < ?")
    .bind(sec - 86_400)
    .run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(sec).run();
}
