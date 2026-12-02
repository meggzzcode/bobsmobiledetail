import {
  checkPreferredDate,
  inquirySchema,
  patchSchema,
  pushSubscriptionSchema,
  type InquiryInput,
  type OwnerInquiryDto,
} from "../../src/shared/inquiry";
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
    return { kind, submissionId, name: firstName, phone, email, location, details };
  }
  const { kind, submissionId, name, phone, email, location, ...details } = v;
  return { kind, submissionId, name, phone, email, location, details };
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
       (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at)
     VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, '', ?, ?)`,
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
}
const COLS =
  "id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at";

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
  sets.push("updated_at = ?");
  vals.push(new Date().toISOString());
  const res = await env.DB.prepare(`UPDATE inquiries SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...vals, id)
    .run();
  if (!res.meta?.changes) return null;
  return getInquiry(env, id);
}

export async function deleteInquiry(env: Env, id: string): Promise<boolean> {
  const res = await env.DB.prepare("DELETE FROM inquiries WHERE id = ?").bind(id).run();
  await env.DB.prepare("DELETE FROM notification_log WHERE inquiry_id = ?").bind(id).run();
  return !!res.meta?.changes;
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

/** Retention: purge finished inquiries older than RETENTION_DAYS and stale throttle rows. */
export async function purgeExpired(env: Env, now: Date = new Date()): Promise<void> {
  const days = Math.max(30, Number(env.RETENTION_DAYS ?? "365") || 365);
  const cutoff = new Date(now.getTime() - days * 86_400_000).toISOString();
  const old = await env.DB.prepare(
    "SELECT id FROM inquiries WHERE status IN ('completed','closed') AND updated_at < ?",
  )
    .bind(cutoff)
    .all<{ id: string }>();
  for (const r of old.results ?? []) await deleteInquiry(env, r.id);
  await env.DB.prepare("DELETE FROM rate_events WHERE at < ?")
    .bind(Math.floor(now.getTime() / 1000) - 86_400)
    .run();
}
