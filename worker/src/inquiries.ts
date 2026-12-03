import {
  checkCompletionDate,
  checkPreferredDate,
  inquirySchema,
  patchSchema,
  pushSubscriptionSchema,
  type HistoryMatchDto,
  type InquiryInput,
  type MatchReason,
  type OwnerInquiryDto,
} from "../../src/shared/inquiry";
import { dtoToExportRecord, toCsv } from "../../src/shared/csv";
import {
  escapeLike,
  normalizeEmail,
  normalizeOrg,
  normalizePhone,
  searchGroups,
} from "../../src/shared/normalize";
import type { Env } from "./types";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alikes

function newReference(kind: "quote" | "partnership"): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `${kind === "quote" ? "Q" : "P"}-${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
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

function split(v: InquiryInput) {
  if (v.kind === "quote") {
    const { kind, submissionId, firstName, phone, email, location, ...details } = v;
    return { kind, submissionId, name: firstName, phone, email, location, details, org: "" };
  }
  const { kind, submissionId, name, phone, email, location, ...details } = v;
  return { kind, submissionId, name, phone, email, location, details, org: details.org };
}

/** Stores the inquiry. A retry with the same submissionId returns the original reference. */
export async function storeInquiry(
  env: Env,
  v: InquiryInput,
): Promise<{ id: string; duplicate: boolean; conflict: boolean }> {
  const s = split(v);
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
    r.details !== JSON.stringify(s.details);
  const existing = await env.DB.prepare(SEL).bind(s.submissionId).first<Stored>();
  if (existing) return { id: existing.id, duplicate: true, conflict: differs(existing) };
  const id = newReference(s.kind);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO inquiries
       (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at,
        phone_norm, email_norm, org_norm)
     VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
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
}
const COLS =
  "id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, completed_service, completed_amount_cents, completed_on, completion_notes";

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
  };
}

const FILTER_STATUSES: Record<string, string[]> = {
  new: ["new"],
  "follow-up": ["contacted", "quoted", "agreed"],
  closed: ["completed", "closed"],
};

export async function listInquiries(env: Env, filter: string | null): Promise<OwnerInquiryDto[]> {
  const statuses = filter ? FILTER_STATUSES[filter] : undefined;
  const where = statuses ? `WHERE status IN (${statuses.map(() => "?").join(",")})` : "";
  const res = await env.DB.prepare(
    `SELECT ${COLS} FROM inquiries ${where} ORDER BY created_at DESC LIMIT 200`,
  )
    .bind(...(statuses ?? []))
    .all<Row>();
  return (res.results ?? []).map(toDto);
}

export const MAX_PAGE = 100;
export const DEFAULT_PAGE = 25;

export interface SearchOpts {
  filter: string | null;
  kind: string | null;
  q: string | null;
  limit: number;
  offset: number;
}
export interface SearchResult {
  inquiries: OwnerInquiryDto[];
  /** Records matching the search + kind + status filter. */
  total: number;
  hasMore: boolean;
  /** Counts per status chip for the current search + kind (ignores the status chip itself). */
  counts: { all: number; new: number; "follow-up": number; closed: number };
}

const LIKE_FIELDS = ["name", "email_norm", "id", "org_norm"];

/** Parameterized WHERE for search text + kind. Every value is bound; LIKE wildcards are escaped. */
function searchWhere(q: string | null, kind: string | null): { sql: string; binds: unknown[] } {
  const clauses: string[] = [];
  const binds: unknown[] = [];
  if (kind === "quote" || kind === "partnership") {
    clauses.push("kind = ?");
    binds.push(kind);
  }
  for (const g of searchGroups(q ?? "")) {
    const ors = LIKE_FIELDS.map((f) => `${f} LIKE ? ESCAPE '\\'`);
    binds.push(...LIKE_FIELDS.map(() => `%${escapeLike(g.text)}%`));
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
  const limit = Math.min(MAX_PAGE, Math.max(1, Math.floor(o.limit) || DEFAULT_PAGE));
  const offset = Math.max(0, Math.floor(o.offset) || 0);
  const base = searchWhere(o.q, o.kind);
  const baseWhere = base.sql ? `WHERE ${base.sql}` : "";
  const grouped = await env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM inquiries ${baseWhere} GROUP BY status`,
  )
    .bind(...base.binds)
    .all<{ status: string; n: number }>();
  const by: Record<string, number> = {};
  for (const r of grouped.results ?? []) by[r.status] = r.n;
  const sum = (ss: string[]) => ss.reduce((a, x) => a + (by[x] ?? 0), 0);
  const counts = {
    all: sum(Object.keys(by)),
    new: sum(FILTER_STATUSES["new"]!),
    "follow-up": sum(FILTER_STATUSES["follow-up"]!),
    closed: sum(FILTER_STATUSES["closed"]!),
  };
  const statuses = o.filter ? FILTER_STATUSES[o.filter] : undefined;
  const total = statuses ? sum(statuses) : counts.all;
  const clauses = [base.sql, statuses ? `status IN (${statuses.map(() => "?").join(",")})` : ""]
    .filter(Boolean)
    .join(" AND ");
  const res = await env.DB.prepare(
    `SELECT ${COLS} FROM inquiries ${clauses ? `WHERE ${clauses}` : ""}
     ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
  )
    .bind(...base.binds, ...(statuses ?? []), limit, offset)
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
    followUp: n("contacted") + n("quoted") + n("agreed"),
    closed: n("completed") + n("closed"),
    total: Object.values(by).reduce((a, b) => a + b, 0),
  };
}

export async function patchInquiry(
  env: Env,
  id: string,
  raw: unknown,
  now: Date = new Date(),
): Promise<OwnerInquiryDto | null | "invalid"> {
  const p = patchSchema.safeParse(raw);
  if (!p.success) return "invalid";
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (p.data.status !== undefined) {
    sets.push("status = ?");
    vals.push(p.data.status);
  }
  if (p.data.note !== undefined) {
    sets.push("owner_note = ?");
    vals.push(p.data.note);
  }
  if (p.data.completion !== undefined) {
    const cur = await env.DB.prepare("SELECT status FROM inquiries WHERE id = ?")
      .bind(id)
      .first<{ status: string }>();
    if (!cur) return null;
    // Completion details only belong to a Completed inquiry (now, or in this same update).
    if ((p.data.status ?? cur.status) !== "completed") return "invalid";
    const c = p.data.completion;
    if (c && checkCompletionDate(c.completedOn, now)) return "invalid";
    const empty = !c || (!c.service && c.amount === null && !c.completedOn && !c.notes);
    sets.push(
      "completed_service = ?",
      "completed_amount_cents = ?",
      "completed_on = ?",
      "completion_notes = ?",
    );
    vals.push(
      empty ? null : c.service || null,
      empty || c.amount === null ? null : Math.round(c.amount * 100),
      empty ? null : c.completedOn || null,
      empty ? null : c.notes || null,
    );
  }
  sets.push("updated_at = ?");
  vals.push(now.toISOString());
  const res = await env.DB.prepare(`UPDATE inquiries SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...vals, id)
    .run();
  if (!res.meta?.changes) return null;
  return getInquiry(env, id);
}

/** Audit rows hold no customer data: only action, opaque reference and a non-personal note. */
export async function audit(
  env: Env,
  action: "delete_inquiry" | "export_csv",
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
  const res = await env.DB.prepare("DELETE FROM inquiries WHERE id = ?").bind(id).run();
  await env.DB.prepare("DELETE FROM notification_log WHERE inquiry_id = ?").bind(id).run();
  return !!res.meta?.changes;
}

/** Manual, owner-initiated permanent deletion with an audit entry (reference + kind/status only). */
export async function deleteInquiryAudited(env: Env, id: string): Promise<boolean> {
  const row = await env.DB.prepare("SELECT kind, status FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ kind: string; status: string }>();
  if (!row) return false;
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

export type RetentionMode = "days" | "indefinite";
/** Retention policy. "days" (default, and the fallback for any unknown value) keeps today's behavior. */
export function retentionPolicy(env: Env): { mode: RetentionMode; days: number } {
  return {
    mode: env.RETENTION_MODE === "indefinite" ? "indefinite" : "days",
    days: Math.max(30, Number(env.RETENTION_DAYS ?? "365") || 365),
  };
}

/**
 * Scheduled cleanup.
 *  - Inquiries: "days" mode deletes completed/closed ones older than RETENTION_DAYS (unchanged).
 *    "indefinite" mode (owner-approved policy only) never expires inquiries automatically.
 *  - Always, in every mode: expired login sessions and stale rate-limit rows.
 */
export async function purgeExpired(env: Env, now: Date = new Date()): Promise<void> {
  const { mode, days } = retentionPolicy(env);
  if (mode === "days") {
    const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
    const old = await env.DB.prepare(
      "SELECT id FROM inquiries WHERE status IN ('completed','closed') AND updated_at < ?",
    )
      .bind(cutoff)
      .all<{ id: string }>();
    for (const r of old.results ?? []) await deleteInquiry(env, r.id);
  }
  const sec = Math.floor(now.getTime() / 1000);
  await env.DB.prepare("DELETE FROM rate_events WHERE at < ?")
    .bind(sec - 86_400)
    .run();
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(sec).run();
}
