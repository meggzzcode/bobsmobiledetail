/**
 * Scheduling core (D1): private appointments, time blocks, community visits and resident slot requests.
 *
 * CONCURRENCY DESIGN (see docs/SCHEDULING-API.md "Concurrency"):
 *  - Cloudflare D1 is SQLite: each statement is atomic and a database executes one query at a time, and
 *    `db.batch([...])` runs its statements in order inside one implicit transaction (all-or-nothing).
 *    (Documented behaviour; not verified against a real D1 database from this repository.)
 *  - So every write that depends on "is the time/slot free?" is ONE conditional statement
 *    (`INSERT ... SELECT ... WHERE NOT EXISTS (overlap)` / `UPDATE ... WHERE NOT EXISTS (overlap)`) and the
 *    caller checks `meta.changes`. There is never a read-then-write on a contended fact. Reads that precede a
 *    write (visit snapshot, idempotency lookup) only choose the values to write or the error to report; the
 *    write statement re-checks everything it relies on (visit status, deadline, `rev`, slot occupancy).
 *  - Multi-statement transitions are batches whose later statements are conditioned on the first one having
 *    applied (EXISTS of its row), so a lost race leaves no partial rows and no orphan customer.
 *  - Unique indexes (active slot, public_ref, token_hash, idempotency keys, completion row) are a backstop:
 *    a violation aborts the whole batch and the caller re-reads the idempotency key to replay.
 */
import {
  addMinutes,
  generateSlots,
  localDayRange,
  localToUtc,
  minutesBetween,
  SchedulingError,
  utcToLocal,
  validDeadline,
} from "../../src/shared/scheduling";
import { todayInGeorgia } from "../../src/shared/inquiry";
import { normalizeEmail, normalizePhone } from "../../src/shared/normalize";
import { randomCode } from "../../src/shared/outbound";
import type {
  Appointment,
  AppointmentKind,
  AppointmentStatus,
  CommunityService,
  SchedulingErrorCode,
  Visit,
  VisitCloseReason,
  VisitStatus,
  VisitWithAppointments,
} from "../../src/shared/scheduling-types";
import type {
  CompleteBody,
  PrivateAppointmentBody,
  PrivatePatchBody,
  VisitCreateBody,
  VisitPatchBody,
} from "../../src/shared/scheduling-input";
import type { D1PreparedStatement, D1Result, Env } from "./types";

/* ------------------------------------------------------------------------------------ errors */

export const ERROR_STATUS: Record<SchedulingErrorCode, number> = {
  disabled: 503,
  slot_taken: 409,
  visit_closed: 409,
  deadline_passed: 409,
  conflict: 409,
  invalid: 422,
  not_found: 404,
  bad_state: 409,
  rate_limited: 429,
  schema_outdated: 503,
};

export class SchedError extends Error {
  constructor(
    public code: SchedulingErrorCode,
    message: string,
    public conflicts: string[] = [],
  ) {
    super(message);
  }
  get status(): number {
    return ERROR_STATUS[this.code];
  }
}
const invalid = (m: string) => new SchedError("invalid", m);

/** Statuses that hold a resident slot. */
const ACTIVE_SLOT = "('requested','confirmed','completed')";
/** How long after a visit ends a resident status link keeps working. */
export const STATUS_LINK_DAYS = 30;

/* ------------------------------------------------------------------------------------ rows */

export interface ApptRow {
  id: string;
  kind: AppointmentKind;
  status: AppointmentStatus;
  inquiry_id: string | null;
  visit_id: string | null;
  slot_index: number | null;
  start_at: string;
  end_at: string;
  local_date: string;
  customer_name: string;
  phone: string;
  vehicle: string;
  vehicle_color: string;
  service: string;
  price_cents: number | null;
  address: string;
  notes: string;
  amount_cents: number | null;
  completed_at: string | null;
  completion_key: string | null;
  public_ref: string;
  token_hash: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface VisitRow {
  id: string;
  public_id: string;
  partner_id: string;
  status: VisitStatus;
  close_reason: VisitCloseReason | null;
  local_date: string;
  start_at: string;
  end_at: string;
  deadline_at: string;
  service_json: string;
  slots_json: string;
  public_arrival: string;
  rev: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  confirmed_at: string | null;
  closed_at: string | null;
}

const parse = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
};

export function toAppointment(r: ApptRow): Appointment {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    inquiryId: r.inquiry_id,
    visitId: r.visit_id,
    slotIndex: r.slot_index,
    startAt: r.start_at,
    endAt: r.end_at,
    localDate: r.local_date,
    customerName: r.customer_name,
    phone: r.phone,
    vehicle: r.vehicle,
    vehicleColor: r.vehicle_color,
    service: r.service,
    priceCents: r.price_cents,
    address: r.address,
    notes: r.notes,
    amountCents: r.amount_cents,
    completedAt: r.completed_at,
    publicRef: r.public_ref,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const EMPTY_SERVICE: CommunityService = {
  name: "",
  description: "",
  suitability: "",
  priceCents: 0,
  durationMin: 0,
  bufferMin: 0,
  setupMin: 0,
  packMin: 0,
};

export const visitService = (r: VisitRow): CommunityService => ({
  ...EMPTY_SERVICE,
  ...parse<Partial<CommunityService>>(r.service_json, {}),
});
export const visitSlots = (r: VisitRow): Visit["slots"] => parse(r.slots_json, []);

export function toVisit(r: VisitRow): Visit {
  return {
    id: r.id,
    partnerId: r.partner_id,
    publicId: r.public_id,
    status: r.status,
    closeReason: r.close_reason,
    localDate: r.local_date,
    startAt: r.start_at,
    endAt: r.end_at,
    deadlineAt: r.deadline_at,
    service: visitService(r),
    publicArrival: r.public_arrival,
    slots: visitSlots(r),
    createdAt: r.created_at,
    confirmedAt: r.confirmed_at,
    closedAt: r.closed_at,
  };
}

const newId = (prefix: string) => `${prefix}-${randomCode(8)}`;
const newRef = () => `BMD-${randomCode(5)}`;

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
export function newStatusToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/* ------------------------------------------------------------------------------------ time helpers */

function guard<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e instanceof SchedulingError) throw invalid(e.message);
    throw e;
  }
}

function windowOf(date: string, startTime: string, endTime?: string, durationMin?: number) {
  return guard(() => {
    const startAt = localToUtc(date, startTime);
    const endAt =
      endTime !== undefined ? localToUtc(date, endTime) : addMinutes(startAt, durationMin ?? 0);
    if (!(endAt > startAt)) throw invalid("The end time must be after the start time.");
    if (minutesBetween(startAt, endAt) > 12 * 60) throw invalid("That is longer than 12 hours.");
    return { startAt, endAt };
  });
}

const hhmm12 = (iso: string): string => {
  const { minutes } = utcToLocal(iso);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/* ------------------------------------------------------------------------------------ overlap rule */

/**
 * SQL predicate "the half-open interval [S,E) is free". Active intervals are confirmed/completed private
 * appointments and blocks, plus visits that are proposed (only while their deadline is in the future) or
 * confirmed. Community resident appointments sit INSIDE their visit and never reserve time on their own.
 * Adjacent intervals (one ends exactly when the next starts) do not overlap.
 */
export function freeSql(
  S: string,
  E: string,
  now: string,
  selfAppt: string | null,
  selfVisit: string | null,
): { sql: string; binds: unknown[] } {
  return {
    sql:
      `(NOT EXISTS (SELECT 1 FROM appointments x WHERE x.kind IN ('private','block') AND x.status IN ('confirmed','completed') AND x.id <> ? AND x.start_at < ? AND ? < x.end_at)` +
      ` AND NOT EXISTS (SELECT 1 FROM visits w WHERE w.id <> ? AND ((w.status = 'proposed' AND w.deadline_at > ?) OR w.status = 'confirmed') AND w.start_at < ? AND ? < w.end_at))`,
    binds: [selfAppt ?? "", E, S, selfVisit ?? "", now, E, S],
  };
}

export async function describeConflicts(
  env: Env,
  S: string,
  E: string,
  now: string,
  selfAppt: string | null,
  selfVisit: string | null,
): Promise<string[]> {
  const out: string[] = [];
  const a = await env.DB.prepare(
    `SELECT kind, start_at, end_at FROM appointments x WHERE x.kind IN ('private','block') AND x.status IN ('confirmed','completed') AND x.id <> ? AND x.start_at < ? AND ? < x.end_at ORDER BY x.start_at LIMIT 3`,
  )
    .bind(selfAppt ?? "", E, S)
    .all<{ kind: string; start_at: string; end_at: string }>();
  for (const r of a.results ?? [])
    out.push(
      `${r.kind === "block" ? "Blocked time" : "A private appointment"} on ${utcToLocal(r.start_at).date}, ${hhmm12(r.start_at)} to ${hhmm12(r.end_at)}`,
    );
  const v = await env.DB.prepare(
    `SELECT start_at, end_at FROM visits w WHERE w.id <> ? AND ((w.status = 'proposed' AND w.deadline_at > ?) OR w.status = 'confirmed') AND w.start_at < ? AND ? < w.end_at ORDER BY w.start_at LIMIT 3`,
  )
    .bind(selfVisit ?? "", now, E, S)
    .all<{ start_at: string; end_at: string }>();
  for (const r of v.results ?? [])
    out.push(
      `A community visit on ${utcToLocal(r.start_at).date}, ${hhmm12(r.start_at)} to ${hhmm12(r.end_at)}`,
    );
  return out;
}

const conflictError = (list: string[]) =>
  new SchedError(
    "conflict",
    list.length
      ? `That time overlaps other work on your schedule: ${list[0]}.`
      : "That time overlaps other work on your schedule.",
    list,
  );

/* ------------------------------------------------------------------------------------ SQL builders */

type Raw = { sql: string; binds: unknown[] };
const raw = (sql: string, ...binds: unknown[]): Raw => ({ sql, binds });
const isRaw = (v: unknown): v is Raw =>
  typeof v === "object" && v !== null && "sql" in v && "binds" in v;

/** `INSERT INTO t (cols) SELECT <values> WHERE <cond>` with bound values; `Raw` values are SQL subqueries. */
function insertWhere(
  table: string,
  values: Record<string, unknown>,
  where: Raw,
  env: Env,
): D1PreparedStatement {
  const cols = Object.keys(values);
  const exprs: string[] = [];
  const binds: unknown[] = [];
  for (const c of cols) {
    const v = values[c];
    if (isRaw(v)) {
      exprs.push(v.sql);
      binds.push(...v.binds);
    } else {
      exprs.push("?");
      binds.push(v === undefined ? null : v);
    }
  }
  return env.DB.prepare(
    `INSERT INTO ${table} (${cols.join(", ")}) SELECT ${exprs.join(", ")} WHERE ${where.sql}`,
  ).bind(...binds, ...where.binds);
}

const and = (...parts: Raw[]): Raw => ({
  sql: parts.map((p) => p.sql).join(" AND "),
  binds: parts.flatMap((p) => p.binds),
});

/* ------------------------------------------------------------------------------------ customers */

export interface CustomerSpec {
  inquiryId?: string | undefined;
  newCustomer?: { name: string; phone: string; email?: string | undefined } | undefined;
}

interface Resolved {
  /** inquiry_id to write on the appointment (an existing row, or a candidate id created in the batch). */
  inquiryId: string;
  isNew: boolean;
  name: string;
  phone: string;
  email: string;
}

async function resolveCustomer(env: Env, c: CustomerSpec, manual: boolean): Promise<Resolved> {
  if (c.inquiryId) {
    const r = await env.DB.prepare("SELECT id, name, phone, email FROM inquiries WHERE id = ?")
      .bind(c.inquiryId)
      .first<{ id: string; name: string; phone: string; email: string }>();
    if (!r) throw new SchedError("not_found", "That customer was not found.");
    return { inquiryId: r.id, isNew: false, name: r.name, phone: r.phone, email: r.email };
  }
  const n = c.newCustomer;
  if (!n) throw invalid("Choose a customer.");
  return {
    inquiryId: `Q${manual ? "M" : ""}-${randomCode(8)}`,
    isNew: true,
    name: n.name,
    phone: n.phone,
    email: n.email ?? "",
  };
}

/**
 * Statements that follow the appointment INSERT in the same batch. They are no-ops unless that INSERT
 * applied (they all require the appointment row to exist), so a lost race leaves nothing behind:
 *   - customer INSERT only if no customer with this normalized phone exists (never merges by name);
 *   - the appointment is re-pointed at the matching customer (the new one or the pre-existing one);
 *   - an arranged customer moves new/contacted/quoted -> agreed (existing status vocabulary).
 */
function customerStatements(
  env: Env,
  apptId: string,
  r: Resolved,
  o: {
    now: string;
    partnerId: string | null;
    origin: "manual" | "website";
    leadSource: string;
    vehicle: string;
    markAgreed: boolean;
    newStatus: "contacted" | "agreed";
  },
): D1PreparedStatement[] {
  const out: D1PreparedStatement[] = [];
  const exists = raw("EXISTS (SELECT 1 FROM appointments WHERE id = ?)", apptId);
  if (r.isNew) {
    const pn = normalizePhone(r.phone);
    out.push(
      insertWhere(
        "inquiries",
        {
          id: r.inquiryId,
          submission_id: `appt-${apptId}`,
          kind: "quote",
          status: o.newStatus,
          name: r.name,
          phone: r.phone,
          email: r.email,
          location: "",
          details: JSON.stringify(o.vehicle ? { makeModel: o.vehicle } : {}),
          owner_note: "",
          created_at: o.now,
          updated_at: o.now,
          phone_norm: pn,
          email_norm: normalizeEmail(r.email),
          org_norm: "",
          origin: o.origin,
          lead_source: o.leadSource,
          lead_source_note: "",
          partner_id: o.partnerId,
        },
        and(
          exists,
          raw("NOT EXISTS (SELECT 1 FROM inquiries WHERE kind = 'quote' AND phone_norm = ?)", pn),
        ),
        env,
      ),
      env.DB.prepare(
        `UPDATE appointments SET inquiry_id = COALESCE((SELECT id FROM inquiries WHERE kind = 'quote' AND phone_norm = ?
           ORDER BY (CASE WHEN partner_id = ? THEN 0 ELSE 1 END), created_at, id LIMIT 1), inquiry_id) WHERE id = ?`,
      ).bind(pn, o.partnerId ?? "", apptId),
    );
  }
  if (o.markAgreed)
    out.push(
      env.DB.prepare(
        `UPDATE inquiries SET status = 'agreed', updated_at = ? WHERE status IN ('new','contacted','quoted')
           AND id = (SELECT inquiry_id FROM appointments WHERE id = ?)`,
      ).bind(o.now, apptId),
    );
  return out;
}

/* ------------------------------------------------------------------------------------ lookups */

const one = async <T>(env: Env, sql: string, ...binds: unknown[]) =>
  env.DB.prepare(sql)
    .bind(...binds)
    .first<T>();

export const getAppointmentRow = (env: Env, id: string) =>
  one<ApptRow>(env, "SELECT * FROM appointments WHERE id = ?", id);
export const getVisitRow = (env: Env, id: string) =>
  one<VisitRow>(env, "SELECT * FROM visits WHERE id = ?", id);
export const getVisitByPublicId = (env: Env, publicId: string) =>
  one<VisitRow>(env, "SELECT * FROM visits WHERE public_id = ?", publicId);

async function needAppt(env: Env, id: string): Promise<ApptRow> {
  const r = await getAppointmentRow(env, id);
  if (!r) throw new SchedError("not_found", "Appointment not found.");
  return r;
}
async function needVisit(env: Env, id: string): Promise<VisitRow> {
  const r = await getVisitRow(env, id);
  if (!r) throw new SchedError("not_found", "Visit not found.");
  return r;
}

/* ------------------------------------------------------------------------------------ deadlines */

/**
 * LAZY DEADLINE ENFORCEMENT (no cron): proposed visits whose decision deadline has passed become closed
 * (reason 'deadline') and their still-requested appointments become not_proceeding. Never confirms
 * anything. Called at the start of every owner schedule/visit read and every public read/write. One batch =
 * one transaction; running it twice is harmless.
 */
export async function expireDueVisits(env: Env, now: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE appointments SET status = 'not_proceeding', updated_at = ? WHERE status = 'requested'
         AND visit_id IN (SELECT id FROM visits WHERE status = 'proposed' AND deadline_at <= ?)`,
    ).bind(now, now),
    env.DB.prepare(
      `UPDATE visits SET status = 'closed', close_reason = 'deadline', closed_at = ?, updated_at = ?, rev = rev + 1
         WHERE status = 'proposed' AND deadline_at <= ?`,
    ).bind(now, now, now),
  ]);
}

/* ------------------------------------------------------------------------------------ private appointments */

/** Final amount of the owner's COMMUNICATED quote for this inquiry (null when none; older databases have no table). */
async function quotedAmount(env: Env, inquiryId: string): Promise<number | null> {
  try {
    const r = await env.DB.prepare(
      "SELECT final_cents FROM quotes WHERE inquiry_id = ? AND status = 'communicated'",
    )
      .bind(inquiryId)
      .first<{ final_cents: number | null }>();
    return r?.final_cents ?? null;
  } catch {
    return null;
  }
}

export async function createPrivate(
  env: Env,
  b: PrivateAppointmentBody,
  now: string,
): Promise<Appointment> {
  const prior = await one<ApptRow>(
    env,
    "SELECT * FROM appointments WHERE idempotency_key = ?",
    b.idempotencyKey,
  );
  if (prior) {
    // The same key with a DIFFERENT appointment is a client bug or a collision, never a silent "success".
    const w = windowOf(b.localDate, b.startTime, b.endTime, b.durationMin);
    if (prior.kind !== "private" || prior.start_at !== w.startAt || prior.end_at !== w.endAt)
      throw new SchedError(
        "conflict",
        "That request id was already used for a different appointment.",
      );
    return toAppointment(prior);
  }
  const { startAt, endAt } = windowOf(b.localDate, b.startTime, b.endTime, b.durationMin);
  const cust = await resolveCustomer(env, b, true);
  // Agreed amount: an explicit price (or explicit null = none) always wins; otherwise an appointment arranged
  // from an inquiry is PREFILLED from the owner's communicated quote. It is an agreed amount, never revenue.
  const agreedCents =
    b.priceCents !== undefined
      ? b.priceCents
      : b.inquiryId
        ? await quotedAmount(env, b.inquiryId)
        : null;
  const id = newId("A");
  for (let attempt = 0; ; attempt++) {
    const free = freeSql(startAt, endAt, now, null, null);
    const stmts = [
      insertWhere(
        "appointments",
        {
          id,
          kind: "private",
          status: "confirmed",
          inquiry_id: cust.inquiryId,
          start_at: startAt,
          end_at: endAt,
          local_date: b.localDate,
          customer_name: cust.name,
          phone: cust.phone,
          vehicle: b.vehicle,
          vehicle_color: "",
          service: b.service,
          price_cents: agreedCents,
          address: b.address ?? "",
          notes: b.notes ?? "",
          public_ref: newRef(),
          idempotency_key: b.idempotencyKey,
          created_at: now,
          updated_at: now,
        },
        and(
          raw(
            cust.isNew ? "1" : "EXISTS (SELECT 1 FROM inquiries WHERE id = ?)",
            ...(cust.isNew ? [] : [cust.inquiryId]),
          ),
          { sql: free.sql, binds: free.binds },
        ),
        env,
      ),
      ...customerStatements(env, id, cust, {
        now,
        partnerId: null,
        origin: "manual",
        leadSource: "",
        vehicle: b.vehicle,
        markAgreed: true,
        newStatus: "agreed",
      }),
    ];
    try {
      const res = await env.DB.batch(stmts);
      if (!res[0]?.meta?.changes) {
        const list = await describeConflicts(env, startAt, endAt, now, null, null);
        if (list.length) throw conflictError(list);
        const again = await one<ApptRow>(
          env,
          "SELECT * FROM appointments WHERE idempotency_key = ?",
          b.idempotencyKey,
        );
        if (again) return toAppointment(again);
        throw new SchedError("not_found", "That customer was not found.");
      }
      return toAppointment(await needAppt(env, id));
    } catch (e) {
      if (e instanceof SchedError) throw e;
      const again = await one<ApptRow>(
        env,
        "SELECT * FROM appointments WHERE idempotency_key = ?",
        b.idempotencyKey,
      );
      if (again) return toAppointment(again);
      if (attempt >= 2) throw e;
    }
  }
}

export async function createBlock(
  env: Env,
  b: {
    localDate: string;
    startTime: string;
    endTime: string;
    notes?: string | undefined;
    idempotencyKey: string;
  },
  now: string,
): Promise<Appointment> {
  const prior = await one<ApptRow>(
    env,
    "SELECT * FROM appointments WHERE idempotency_key = ?",
    b.idempotencyKey,
  );
  if (prior) {
    const w = windowOf(b.localDate, b.startTime, b.endTime);
    if (prior.kind !== "block" || prior.start_at !== w.startAt || prior.end_at !== w.endAt)
      throw new SchedError(
        "conflict",
        "That request id was already used for different blocked time.",
      );
    return toAppointment(prior);
  }
  const { startAt, endAt } = windowOf(b.localDate, b.startTime, b.endTime);
  const id = newId("A");
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await env.DB.batch([
        insertWhere(
          "appointments",
          {
            id,
            kind: "block",
            status: "confirmed",
            start_at: startAt,
            end_at: endAt,
            local_date: b.localDate,
            notes: b.notes ?? "",
            public_ref: newRef(),
            idempotency_key: b.idempotencyKey,
            created_at: now,
            updated_at: now,
          },
          and(freeSql(startAt, endAt, now, null, null)),
          env,
        ),
      ]);
      if (!res[0]?.meta?.changes) {
        const list = await describeConflicts(env, startAt, endAt, now, null, null);
        if (list.length) throw conflictError(list);
        const again = await one<ApptRow>(
          env,
          "SELECT * FROM appointments WHERE idempotency_key = ?",
          b.idempotencyKey,
        );
        if (again) return toAppointment(again);
        throw new SchedError("conflict", "That time overlaps other work on your schedule.");
      }
      return toAppointment(await needAppt(env, id));
    } catch (e) {
      if (e instanceof SchedError) throw e;
      const again = await one<ApptRow>(
        env,
        "SELECT * FROM appointments WHERE idempotency_key = ?",
        b.idempotencyKey,
      );
      if (again) return toAppointment(again);
      if (attempt >= 2) throw e;
    }
  }
}

export async function updatePrivate(
  env: Env,
  id: string,
  p: PrivatePatchBody,
  now: string,
): Promise<Appointment> {
  const cur = await needAppt(env, id);
  if (cur.kind === "community")
    throw new SchedError("bad_state", "Use the visit to change a resident booking.");
  if (cur.status !== "confirmed")
    throw new SchedError("bad_state", "Only a scheduled appointment can be changed.");
  const local = utcToLocal(cur.start_at);
  const date = p.localDate ?? cur.local_date;
  const startTime = p.startTime ?? local.time;
  const endTime = p.endTime;
  let durationMin = p.durationMin;
  if (endTime === undefined && durationMin === undefined) {
    durationMin = minutesBetween(cur.start_at, cur.end_at);
  }
  const { startAt, endAt } = windowOf(date, startTime, endTime, durationMin);
  const free = freeSql(startAt, endAt, now, id, null);
  const res = await env.DB.prepare(
    `UPDATE appointments SET start_at = ?, end_at = ?, local_date = ?, vehicle = ?, service = ?, address = ?,
       price_cents = ?, notes = ?, updated_at = ?
     WHERE id = ? AND status = 'confirmed' AND kind IN ('private','block') AND ${free.sql}`,
  )
    .bind(
      startAt,
      endAt,
      date,
      p.vehicle ?? cur.vehicle,
      p.service ?? cur.service,
      p.address ?? cur.address,
      p.priceCents !== undefined ? p.priceCents : cur.price_cents,
      p.notes ?? cur.notes,
      now,
      id,
      ...free.binds,
    )
    .run();
  if (!res.meta?.changes) {
    const list = await describeConflicts(env, startAt, endAt, now, id, null);
    if (list.length) throw conflictError(list);
    throw new SchedError("bad_state", "That appointment can no longer be changed.");
  }
  return toAppointment(await needAppt(env, id));
}

/** Cancel keeps the customer and the appointment row (history). Idempotent. */
export async function cancelAppointment(env: Env, id: string, now: string): Promise<Appointment> {
  const cur = await needAppt(env, id);
  if (cur.status === "canceled") return toAppointment(cur);
  // One batch: the appointment is canceled and, when it was the customer's last open appointment, a record that
  // said "Appointment agreed" goes back to Quote given (a quote was communicated) or Contacted, so it never claims
  // a schedule entry that no longer exists. Other statuses are left alone.
  const out = await env.DB.batch([
    env.DB.prepare(
      `UPDATE appointments SET status = 'canceled', updated_at = ?
         WHERE id = ? AND status IN ('confirmed','requested')`,
    ).bind(now, id),
    env.DB.prepare(
      `UPDATE inquiries SET updated_at = ?,
         status = CASE WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.inquiry_id = inquiries.id AND q.status = 'communicated')
                       THEN 'quoted' ELSE 'contacted' END
       WHERE kind = 'quote' AND status = 'agreed' AND id = ?
         AND EXISTS (SELECT 1 FROM appointments WHERE id = ? AND status = 'canceled' AND updated_at = ?)
         AND NOT EXISTS (SELECT 1 FROM appointments o WHERE o.inquiry_id = inquiries.id
                         AND o.kind IN ('private','community') AND o.status = 'confirmed')`,
    ).bind(now, cur.inquiry_id ?? "", id, now),
  ]);
  const res = out[0]!;
  if (!res.meta?.changes) {
    const again = await needAppt(env, id);
    if (again.status === "canceled") return toAppointment(again);
    throw new SchedError("bad_state", "That appointment cannot be canceled.");
  }
  return toAppointment(await needAppt(env, id));
}

/* ------------------------------------------------------------------------------------ completion */

/**
 * Marks a confirmed appointment completed and records the job in the customer history, all in one batch:
 *  - amount absent/null stays NULL (never 0, never the listed price);
 *  - the linked inquiry gets the existing completion fields when it has none (and belongs to the same
 *    partnership for community jobs), otherwise a NEW manual inquiry row is created for this job (same
 *    contact, same partner_id) so history, CSV and partnership revenue keep working unchanged;
 *  - `inquiries.completion_appointment_id` is UNIQUE, so retries/double taps can never add a second row.
 */
export async function completeAppointment(
  env: Env,
  id: string,
  b: CompleteBody,
  now: string,
): Promise<Appointment> {
  const cur = await needAppt(env, id);
  if (cur.kind === "block") throw new SchedError("bad_state", "Blocked time cannot be completed.");
  if (cur.status === "completed") return toAppointment(cur); // repeated tap / retry: same result
  if (cur.status !== "confirmed")
    throw new SchedError("bad_state", "Only a confirmed appointment can be completed.");
  const visit = cur.visit_id ? await getVisitRow(env, cur.visit_id) : null;
  const partnerId = visit?.partner_id ?? null;
  const service = (b.service ?? cur.service).trim();
  const amount = b.amountCents ?? null;
  const today = todayInGeorgia(new Date(now));
  const completedOn = cur.local_date < today ? cur.local_date : today;
  const notes = (b.notes ?? "").trim();
  const stmts: D1PreparedStatement[] = [
    env.DB.prepare(
      `UPDATE appointments SET status = 'completed', completed_at = ?, amount_cents = ?, service = ?,
         completion_key = ?, updated_at = ? WHERE id = ? AND status = 'confirmed'`,
    ).bind(now, amount, service, b.idempotencyKey, now, id),
    env.DB.prepare(
      `UPDATE inquiries SET status = 'completed', completed_service = ?, completed_amount_cents = ?, completed_on = ?,
         completion_notes = ?, completion_appointment_id = ?, updated_at = ?
       WHERE id = ? AND kind = 'quote' AND completed_service IS NULL AND completed_amount_cents IS NULL
         AND completed_on IS NULL AND completion_notes IS NULL AND completion_appointment_id IS NULL
         AND (? IS NULL OR partner_id = ?)
         AND EXISTS (SELECT 1 FROM appointments WHERE id = ? AND status = 'completed' AND completion_key = ?)
         AND NOT EXISTS (SELECT 1 FROM inquiries WHERE completion_appointment_id = ?)`,
    ).bind(
      service || null,
      amount,
      completedOn,
      notes || null,
      id,
      now,
      cur.inquiry_id,
      partnerId,
      partnerId,
      id,
      b.idempotencyKey,
      id,
    ),
    env.DB.prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note,
         created_at, updated_at, phone_norm, email_norm, org_norm, origin, lead_source, lead_source_note,
         partner_id, completed_service, completed_amount_cents, completed_on, completion_notes, completion_appointment_id)
       SELECT ?, ?, 'quote', 'completed', a.customer_name, a.phone, COALESCE(i.email, ''), COALESCE(i.location, ''),
         json_object('makeModel', a.vehicle), '', ?, ?, ?, COALESCE(i.email_norm, ''), '', 'manual',
         CASE WHEN ? IS NOT NULL THEN 'partner' ELSE COALESCE(i.lead_source, '') END, '',
         COALESCE(?, i.partner_id), ?, ?, ?, ?, a.id
       FROM appointments a LEFT JOIN inquiries i ON i.id = a.inquiry_id
       WHERE a.id = ? AND a.status = 'completed' AND a.completion_key = ?
         AND NOT EXISTS (SELECT 1 FROM inquiries WHERE completion_appointment_id = a.id)`,
    ).bind(
      newId("QM"),
      `appt-${id}`,
      now,
      now,
      normalizePhone(cur.phone),
      partnerId,
      partnerId,
      service || null,
      amount,
      completedOn,
      notes || null,
      id,
      b.idempotencyKey,
    ),
  ];
  if (cur.visit_id)
    stmts.push(
      env.DB.prepare(
        `UPDATE visits SET status = 'completed', updated_at = ? WHERE id = ? AND status = 'confirmed' AND end_at <= ?
           AND NOT EXISTS (SELECT 1 FROM appointments WHERE visit_id = visits.id AND status IN ('requested','confirmed'))`,
      ).bind(now, cur.visit_id, now),
    );
  const res = await env.DB.batch(stmts);
  if (!res[0]?.meta?.changes) {
    const again = await needAppt(env, id);
    if (again.status === "completed") return toAppointment(again);
    throw new SchedError("bad_state", "That appointment can no longer be completed.");
  }
  return toAppointment(await needAppt(env, id));
}

/* ------------------------------------------------------------------------------------ visits */

export interface VisitPlan {
  startAt: string;
  endAt: string;
  deadlineAt: string;
  slots: Visit["slots"];
}

function planVisit(
  v: {
    localDate: string;
    startTime: string;
    endTime: string;
    deadlineLocalDate: string;
    deadlineTime: string;
    service: CommunityService;
  },
  now: string,
): VisitPlan {
  return guard(() => {
    const startAt = localToUtc(v.localDate, v.startTime);
    const endAt = localToUtc(v.localDate, v.endTime);
    if (!(startAt > now)) throw invalid("The visit must start in the future.");
    const deadlineAt = localToUtc(v.deadlineLocalDate, v.deadlineTime);
    if (!validDeadline(deadlineAt, startAt, now))
      throw invalid("The decision deadline must be in the future and before the visit starts.");
    const slots = generateSlots(startAt, endAt, v.service);
    return { startAt, endAt, deadlineAt, slots };
  });
}

export async function previewVisit(
  env: Env,
  v: Omit<VisitCreateBody, "idempotencyKey"> & { idempotencyKey?: string | undefined },
  now: string,
): Promise<{ slots: Visit["slots"]; conflicts: string[] }> {
  const plan = planVisit({ ...v, service: v.service }, now);
  return {
    slots: plan.slots,
    conflicts: await describeConflicts(env, plan.startAt, plan.endAt, now, null, null),
  };
}

export async function createVisit(
  env: Env,
  v: VisitCreateBody,
  now: string,
): Promise<VisitWithAppointments> {
  const prior = await one<VisitRow>(
    env,
    "SELECT * FROM visits WHERE idempotency_key = ?",
    v.idempotencyKey,
  );
  if (prior) {
    // Compared on the identity of the visit (partnership + start), not re-planned: a legitimate retry made after
    // the deadline has passed must still replay the original.
    let sameStart = false;
    try {
      sameStart = prior.start_at === localToUtc(v.localDate, v.startTime);
    } catch {
      /* an invalid time can never equal a stored one */
    }
    if (prior.partner_id !== v.partnerId || !sameStart)
      throw new SchedError("conflict", "That request id was already used for a different visit.");
    return withAppointments(env, prior);
  }
  const plan = planVisit(v, now);
  const id = newId("V");
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await env.DB.batch([
        insertWhere(
          "visits",
          {
            id,
            public_id: randomCode(10),
            partner_id: v.partnerId,
            status: "proposed",
            local_date: v.localDate,
            start_at: plan.startAt,
            end_at: plan.endAt,
            deadline_at: plan.deadlineAt,
            service_json: JSON.stringify(v.service),
            slots_json: JSON.stringify(plan.slots),
            public_arrival: v.publicArrival ?? "",
            rev: 0,
            idempotency_key: v.idempotencyKey,
            created_at: now,
            updated_at: now,
          },
          and(
            raw(
              "EXISTS (SELECT 1 FROM inquiries p WHERE p.id = ? AND p.kind = 'partnership' AND p.community_enabled = 1)",
              v.partnerId,
            ),
            freeSql(plan.startAt, plan.endAt, now, null, null),
          ),
          env,
        ),
      ]);
      if (!res[0]?.meta?.changes) {
        const again = await one<VisitRow>(
          env,
          "SELECT * FROM visits WHERE idempotency_key = ?",
          v.idempotencyKey,
        );
        if (again) return withAppointments(env, again);
        const p = await one<{ kind: string; community_enabled: number }>(
          env,
          "SELECT kind, community_enabled FROM inquiries WHERE id = ?",
          v.partnerId,
        );
        if (!p || p.kind !== "partnership")
          throw new SchedError("not_found", "Partnership not found.");
        if (!p.community_enabled)
          throw new SchedError("bad_state", "Turn on community scheduling for this partner first.");
        throw conflictError(
          await describeConflicts(env, plan.startAt, plan.endAt, now, null, null),
        );
      }
      return withAppointments(env, await needVisit(env, id));
    } catch (e) {
      if (e instanceof SchedError) throw e;
      const again = await one<VisitRow>(
        env,
        "SELECT * FROM visits WHERE idempotency_key = ?",
        v.idempotencyKey,
      );
      if (again) return withAppointments(env, again);
      if (attempt >= 2) throw e;
    }
  }
}

/** Edit a visit. Only while it is proposed and has zero active appointments (re-checked in the UPDATE). */
export async function updateVisit(
  env: Env,
  id: string,
  p: VisitPatchBody,
  now: string,
): Promise<VisitWithAppointments> {
  const cur = await needVisit(env, id);
  if (cur.status !== "proposed")
    throw new SchedError("bad_state", "Only a proposed visit can be edited.");
  const local = utcToLocal(cur.start_at);
  const dl = utcToLocal(cur.deadline_at);
  const service = p.service ?? visitService(cur);
  const plan = planVisit(
    {
      localDate: p.localDate ?? cur.local_date,
      startTime: p.startTime ?? local.time,
      endTime: p.endTime ?? utcToLocal(cur.end_at).time,
      deadlineLocalDate: p.deadlineLocalDate ?? dl.date,
      deadlineTime: p.deadlineTime ?? dl.time,
      service,
    },
    now,
  );
  const free = freeSql(plan.startAt, plan.endAt, now, null, id);
  const res = await env.DB.prepare(
    `UPDATE visits SET local_date = ?, start_at = ?, end_at = ?, deadline_at = ?, service_json = ?, slots_json = ?,
       public_arrival = ?, rev = rev + 1, updated_at = ?
     WHERE id = ? AND status = 'proposed'
       AND NOT EXISTS (SELECT 1 FROM appointments WHERE visit_id = visits.id AND status IN ${ACTIVE_SLOT})
       AND ${free.sql}`,
  )
    .bind(
      p.localDate ?? cur.local_date,
      plan.startAt,
      plan.endAt,
      plan.deadlineAt,
      JSON.stringify(service),
      JSON.stringify(plan.slots),
      p.publicArrival ?? cur.public_arrival,
      now,
      id,
      ...free.binds,
    )
    .run();
  if (!res.meta?.changes) {
    const again = await needVisit(env, id);
    if (again.status !== "proposed")
      throw new SchedError("bad_state", "Only a proposed visit can be edited.");
    const n = await one<{ n: number }>(
      env,
      `SELECT COUNT(*) AS n FROM appointments WHERE visit_id = ? AND status IN ${ACTIVE_SLOT}`,
      id,
    );
    if ((n?.n ?? 0) > 0)
      throw new SchedError(
        "bad_state",
        "This visit already has requests, so it can no longer be edited.",
      );
    throw conflictError(await describeConflicts(env, plan.startAt, plan.endAt, now, null, id));
  }
  return withAppointments(env, await needVisit(env, id));
}

/** proposed -> confirmed, and its requested appointments -> confirmed, in one transaction. */
export async function confirmVisit(
  env: Env,
  id: string,
  now: string,
): Promise<VisitWithAppointments> {
  await expireDueVisits(env, now);
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE visits SET status = 'confirmed', confirmed_at = ?, updated_at = ?, rev = rev + 1
         WHERE id = ? AND status = 'proposed' AND deadline_at > ?`,
    ).bind(now, now, id, now),
    env.DB.prepare(
      `UPDATE appointments SET status = 'confirmed', updated_at = ? WHERE visit_id = ? AND status = 'requested'
         AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status = 'confirmed' AND confirmed_at = ?)`,
    ).bind(now, id, id, now),
    env.DB.prepare(
      `UPDATE inquiries SET status = 'agreed', updated_at = ? WHERE status IN ('new','contacted','quoted')
         AND id IN (SELECT inquiry_id FROM appointments WHERE visit_id = ? AND status = 'confirmed')
         AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status = 'confirmed' AND confirmed_at = ?)`,
    ).bind(now, id, id, now),
  ]);
  if (!res[0]?.meta?.changes) {
    const v = await needVisit(env, id);
    if (v.status === "closed" && v.close_reason === "deadline")
      throw new SchedError(
        "deadline_passed",
        "The decision deadline passed, so this visit was closed.",
      );
    throw new SchedError("bad_state", "This visit is not waiting for a decision.");
  }
  return withAppointments(env, await needVisit(env, id));
}

/** proposed -> closed (owner_closed); requested appointments -> not_proceeding; the window is released. */
export async function closeVisit(
  env: Env,
  id: string,
  now: string,
): Promise<VisitWithAppointments> {
  await expireDueVisits(env, now);
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE visits SET status = 'closed', close_reason = 'owner_closed', closed_at = ?, updated_at = ?, rev = rev + 1
         WHERE id = ? AND status = 'proposed'`,
    ).bind(now, now, id),
    env.DB.prepare(
      `UPDATE appointments SET status = 'not_proceeding', updated_at = ? WHERE visit_id = ? AND status = 'requested'
         AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status = 'closed' AND closed_at = ?)`,
    ).bind(now, id, id, now),
  ]);
  if (!res[0]?.meta?.changes) {
    await needVisit(env, id);
    throw new SchedError("bad_state", "Only a proposed visit can be closed.");
  }
  return withAppointments(env, await needVisit(env, id));
}

/** confirmed -> canceled (owner_canceled); active appointments -> canceled (rows kept as history). */
export async function cancelVisit(
  env: Env,
  id: string,
  now: string,
): Promise<VisitWithAppointments> {
  await expireDueVisits(env, now);
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE visits SET status = 'canceled', close_reason = 'owner_canceled', closed_at = ?, updated_at = ?, rev = rev + 1
         WHERE id = ? AND status = 'confirmed'`,
    ).bind(now, now, id),
    env.DB.prepare(
      `UPDATE appointments SET status = 'canceled', updated_at = ? WHERE visit_id = ? AND status IN ('requested','confirmed')
         AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status = 'canceled' AND closed_at = ?)`,
    ).bind(now, id, id, now),
    // Residents whose LAST confirmed appointment just went away are no longer "agreed" (a provisional request
    // never was one): back to Quote given when a quote was communicated, otherwise Contacted.
    env.DB.prepare(
      `UPDATE inquiries SET updated_at = ?,
         status = CASE WHEN EXISTS (SELECT 1 FROM quotes q WHERE q.inquiry_id = inquiries.id AND q.status = 'communicated')
                       THEN 'quoted' ELSE 'contacted' END
       WHERE kind = 'quote' AND status = 'agreed'
         AND id IN (SELECT inquiry_id FROM appointments WHERE visit_id = ? AND status = 'canceled' AND updated_at = ?)
         AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status = 'canceled' AND closed_at = ?)
         AND NOT EXISTS (SELECT 1 FROM appointments o WHERE o.inquiry_id = inquiries.id
                         AND o.kind IN ('private','community') AND o.status = 'confirmed')`,
    ).bind(now, id, now, id, now),
  ]);
  if (!res[0]?.meta?.changes) {
    await needVisit(env, id);
    throw new SchedError("bad_state", "Only a confirmed visit can be canceled.");
  }
  return withAppointments(env, await needVisit(env, id));
}

/* ------------------------------------------------------------------------------------ resident bookings */

export interface BookingInput {
  visit: VisitRow;
  slotIndex: number;
  customer: CustomerSpec;
  vehicle: string;
  vehicleColor: string;
  notes: string;
  idempotencyKey: string;
  /** Public bookings get a status token (only its hash is stored); owner reservations do not. */
  withToken: boolean;
  now: string;
}

export interface BookingResult {
  appointment: ApptRow;
  /** Present for public bookings (new or replayed: a replay rotates the token, see docs). */
  token: string | null;
  replay: boolean;
}

function classifyVisit(v: VisitRow, now: string): SchedError | null {
  if (v.status !== "proposed" && v.status !== "confirmed")
    return new SchedError("visit_closed", "This visit is no longer taking requests.");
  if (v.deadline_at <= now)
    return new SchedError("deadline_passed", "The deadline for requests has passed.");
  if (v.start_at <= now) return new SchedError("visit_closed", "This visit has already started.");
  return null;
}

/**
 * The ONE write path for a resident slot (public request and owner manual reservation share it).
 * One batch: [appointment INSERT, (customer INSERT, appointment re-point), (status bump)]. The INSERT applies
 * only if the visit is proposed/confirmed, before its deadline and start, unchanged since read (`rev`),
 * community pages are enabled, and no active appointment holds the slot. Its status is 'confirmed' when the
 * visit already is, else 'requested', decided inside the same statement.
 */
export async function bookSlot(env: Env, b: BookingInput): Promise<BookingResult> {
  const replayOf = async (): Promise<BookingResult | null> => {
    const prior = await one<ApptRow>(
      env,
      "SELECT * FROM appointments WHERE idempotency_key = ?",
      b.idempotencyKey,
    );
    if (!prior) return null;
    if (prior.visit_id !== b.visit.id || prior.slot_index !== b.slotIndex)
      throw invalid("That request id was already used.");
    let token: string | null = null;
    if (b.withToken) {
      // The token is stored only as a hash, so a retry cannot be handed the original: it gets a fresh one
      // (the previous link stops working). The retrying client is the one that holds this request id.
      token = newStatusToken();
      await env.DB.prepare("UPDATE appointments SET token_hash = ? WHERE id = ?")
        .bind(await sha256Hex(token), prior.id)
        .run();
    }
    return { appointment: prior, token, replay: true };
  };
  const first = await replayOf();
  if (first) return first;

  for (let attempt = 0; attempt < 4; attempt++) {
    const visit = attempt === 0 ? b.visit : await needVisit(env, b.visit.id);
    const bad = classifyVisit(visit, b.now);
    if (bad) throw bad;
    const slot = visitSlots(visit).find((s) => s.index === b.slotIndex);
    if (!slot) throw invalid("That time slot does not exist.");
    const svc = visitService(visit);
    const cust = await resolveCustomer(env, b.customer, !b.withToken);
    const id = newId("A");
    const token = b.withToken ? newStatusToken() : null;
    const statusExpr = raw(
      "(SELECT CASE status WHEN 'confirmed' THEN 'confirmed' ELSE 'requested' END FROM visits WHERE id = ?)",
      visit.id,
    );
    const where = and(
      raw(
        `EXISTS (SELECT 1 FROM visits v WHERE v.id = ? AND v.status IN ('proposed','confirmed') AND v.deadline_at > ? AND v.start_at > ? AND v.rev = ?
           AND EXISTS (SELECT 1 FROM inquiries p WHERE p.id = v.partner_id AND p.community_enabled = 1))`,
        visit.id,
        b.now,
        b.now,
        visit.rev,
      ),
      raw(
        `NOT EXISTS (SELECT 1 FROM appointments a WHERE a.visit_id = ? AND a.slot_index = ? AND a.status IN ${ACTIVE_SLOT})`,
        visit.id,
        b.slotIndex,
      ),
      raw(
        cust.isNew ? "1" : "EXISTS (SELECT 1 FROM inquiries WHERE id = ?)",
        ...(cust.isNew ? [] : [cust.inquiryId]),
      ),
    );
    const stmts = [
      insertWhere(
        "appointments",
        {
          id,
          kind: "community",
          status: statusExpr,
          inquiry_id: cust.inquiryId,
          visit_id: visit.id,
          slot_index: b.slotIndex,
          start_at: slot.startAt,
          end_at: slot.endAt,
          local_date: visit.local_date,
          customer_name: cust.name,
          phone: cust.phone,
          vehicle: b.vehicle,
          vehicle_color: b.vehicleColor,
          service: svc.name,
          price_cents: svc.priceCents,
          address: "",
          notes: b.notes,
          public_ref: newRef(),
          token_hash: token ? await sha256Hex(token) : null,
          idempotency_key: b.idempotencyKey,
          created_at: b.now,
          updated_at: b.now,
        },
        where,
        env,
      ),
      ...customerStatements(env, id, cust, {
        now: b.now,
        partnerId: visit.partner_id,
        origin: b.withToken ? "website" : "manual",
        leadSource: "partner",
        vehicle: b.vehicle,
        // Linked customers move to 'agreed' only once the visit is confirmed (re-checked in SQL).
        markAgreed: visit.status === "confirmed",
        newStatus: visit.status === "confirmed" ? "agreed" : "contacted",
      }),
    ];
    let res: D1Result[];
    try {
      res = await env.DB.batch(stmts);
    } catch (e) {
      const again = await replayOf(); // concurrent retry of the same request id (or a ref collision)
      if (again) return again;
      if (attempt >= 2) throw e;
      continue;
    }
    if (res[0]?.meta?.changes)
      return { appointment: await needAppt(env, id), token, replay: false };
    // Lost: explain why from the current state (never from the stale snapshot).
    const fresh = await needVisit(env, visit.id);
    const why = classifyVisit(fresh, b.now);
    if (why) throw why;
    const taken = await one<{ n: number }>(
      env,
      `SELECT COUNT(*) AS n FROM appointments WHERE visit_id = ? AND slot_index = ? AND status IN ${ACTIVE_SLOT}`,
      visit.id,
      b.slotIndex,
    );
    if (taken?.n)
      throw new SchedError("slot_taken", "Sorry, that time was just taken. Please choose another.");
    const again = await replayOf();
    if (again) return again;
    const en = await one<{ community_enabled: number }>(
      env,
      "SELECT community_enabled FROM inquiries WHERE id = ?",
      fresh.partner_id,
    );
    if (!en?.community_enabled)
      throw new SchedError("visit_closed", "This visit is no longer taking requests.");
    if (
      b.customer.inquiryId &&
      !(await one(env, "SELECT 1 AS x FROM inquiries WHERE id = ?", b.customer.inquiryId))
    )
      throw new SchedError("not_found", "That customer was not found.");
    // else the visit was edited/updated under us (rev changed): loop and retry with the fresh snapshot
  }
  throw new SchedError("conflict", "Please try again.");
}

/** Owner: move a community appointment to another free slot of the same visit (conditional UPDATE). */
export async function moveAppointment(
  env: Env,
  id: string,
  slotIndex: number,
  now: string,
): Promise<Appointment> {
  const cur = await needAppt(env, id);
  if (cur.kind !== "community" || !cur.visit_id)
    throw new SchedError("bad_state", "Only a resident booking can be moved to another slot.");
  if (cur.status !== "requested" && cur.status !== "confirmed")
    throw new SchedError("bad_state", "That booking can no longer be moved.");
  const visit = await needVisit(env, cur.visit_id);
  if (visit.status !== "proposed" && visit.status !== "confirmed")
    throw new SchedError("visit_closed", "This visit is no longer active.");
  const slot = visitSlots(visit).find((s) => s.index === slotIndex);
  if (!slot) throw invalid("That time slot does not exist.");
  const res = await env.DB.prepare(
    `UPDATE appointments SET slot_index = ?, start_at = ?, end_at = ?, updated_at = ?
     WHERE id = ? AND kind = 'community' AND status IN ('requested','confirmed')
       AND EXISTS (SELECT 1 FROM visits WHERE id = ? AND status IN ('proposed','confirmed') AND rev = ?)
       AND NOT EXISTS (SELECT 1 FROM appointments o WHERE o.visit_id = ? AND o.slot_index = ? AND o.status IN ${ACTIVE_SLOT} AND o.id <> ?)`,
  )
    .bind(
      slotIndex,
      slot.startAt,
      slot.endAt,
      now,
      id,
      visit.id,
      visit.rev,
      visit.id,
      slotIndex,
      id,
    )
    .run();
  if (!res.meta?.changes) {
    const taken = await one<{ n: number }>(
      env,
      `SELECT COUNT(*) AS n FROM appointments WHERE visit_id = ? AND slot_index = ? AND status IN ${ACTIVE_SLOT} AND id <> ?`,
      visit.id,
      slotIndex,
      id,
    );
    if (taken?.n) throw new SchedError("slot_taken", "That slot is already taken.");
    throw new SchedError("bad_state", "That booking can no longer be moved.");
  }
  return toAppointment(await needAppt(env, id));
}

/* ------------------------------------------------------------------------------------ reads */

export async function withAppointments(env: Env, v: VisitRow): Promise<VisitWithAppointments> {
  const res = await env.DB.prepare(
    "SELECT * FROM appointments WHERE visit_id = ? ORDER BY slot_index, created_at",
  )
    .bind(v.id)
    .all<ApptRow>();
  return decorate(v, res.results ?? []);
}

function decorate(v: VisitRow, rows: ApptRow[]): VisitWithAppointments {
  const base = toVisit(v);
  const reserved = rows.filter((r) =>
    ["requested", "confirmed", "completed"].includes(r.status),
  ).length;
  return {
    ...base,
    appointments: rows.map(toAppointment),
    reserved,
    available: Math.max(0, base.slots.length - reserved),
  };
}

export async function getVisit(env: Env, id: string, now: string): Promise<VisitWithAppointments> {
  await expireDueVisits(env, now);
  return withAppointments(env, await needVisit(env, id));
}

const MAX_VISITS = 60;

async function attach(env: Env, visits: VisitRow[]): Promise<VisitWithAppointments[]> {
  if (!visits.length) return [];
  const res = await env.DB.prepare(
    `SELECT * FROM appointments WHERE visit_id IN (${visits.map(() => "?").join(",")}) ORDER BY slot_index, created_at`,
  )
    .bind(...visits.map((v) => v.id))
    .all<ApptRow>();
  const by = new Map<string, ApptRow[]>();
  for (const r of res.results ?? []) {
    const l = by.get(r.visit_id ?? "") ?? [];
    l.push(r);
    by.set(r.visit_id ?? "", l);
  }
  return visits.map((v) => decorate(v, by.get(v.id) ?? []));
}

export async function listVisits(
  env: Env,
  partnerId: string | null,
  now: string,
): Promise<VisitWithAppointments[]> {
  await expireDueVisits(env, now);
  const res = partnerId
    ? await env.DB.prepare(
        "SELECT * FROM visits WHERE partner_id = ? ORDER BY start_at DESC LIMIT ?",
      )
        .bind(partnerId, MAX_VISITS)
        .all<VisitRow>()
    : await env.DB.prepare("SELECT * FROM visits ORDER BY start_at DESC LIMIT ?")
        .bind(MAX_VISITS)
        .all<VisitRow>();
  return attach(env, res.results ?? []);
}

const MAX_RANGE_DAYS = 62;

export async function getSchedule(env: Env, from: string, to: string, now: string) {
  const range = guard(() => ({ s: localDayRange(from).startAt, e: localDayRange(to).endAt }));
  if (!(range.e > range.s)) throw invalid("The end date must not be before the start date.");
  if (minutesBetween(range.s, range.e) > MAX_RANGE_DAYS * 24 * 60)
    throw invalid("Choose a range of at most 62 days.");
  await expireDueVisits(env, now);
  const a = await env.DB.prepare(
    `SELECT * FROM appointments WHERE kind IN ('private','block') AND status IN ('confirmed','completed')
       AND start_at < ? AND end_at > ? ORDER BY start_at, id`,
  )
    .bind(range.e, range.s)
    .all<ApptRow>();
  const v = await env.DB.prepare(
    `SELECT * FROM visits WHERE status <> 'draft' AND start_at < ? AND end_at > ? ORDER BY start_at, id LIMIT ?`,
  )
    .bind(range.e, range.s, MAX_VISITS)
    .all<VisitRow>();
  return {
    from,
    to,
    appointments: (a.results ?? []).map(toAppointment),
    visits: await attach(env, v.results ?? []),
  };
}

/* ------------------------------------------------------------------------------------ data lifecycle */

/** Deleting a customer/partnership removes their scheduling rows too (no orphans). */
export async function cleanupForInquiry(env: Env, id: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM appointments WHERE inquiry_id = ?").bind(id),
    env.DB.prepare(
      "DELETE FROM appointments WHERE visit_id IN (SELECT id FROM visits WHERE partner_id = ?)",
    ).bind(id),
    env.DB.prepare("DELETE FROM visits WHERE partner_id = ?").bind(id),
  ]);
}

/**
 * True when a customer still has a requested or confirmed private appointment. Such a record cannot be marked
 * Completed or Closed by hand, or deleted: the appointment would be left contradicting (or vanish with) it.
 */
export async function hasOpenAppointments(env: Env, inquiryId: string): Promise<boolean> {
  const r = await one<{ n: number }>(
    env,
    "SELECT COUNT(*) AS n FROM appointments WHERE inquiry_id = ? AND kind = 'private' AND status IN ('requested','confirmed')",
    inquiryId,
  ).catch(() => null); // a database older than 0006 has no appointments table
  return (r?.n ?? 0) > 0;
}

/** True when the customer has a confirmed appointment on the schedule (what "Appointment agreed" means). */
export async function hasConfirmedAppointment(env: Env, inquiryId: string): Promise<boolean> {
  const r = await one<{ n: number }>(
    env,
    "SELECT COUNT(*) AS n FROM appointments WHERE inquiry_id = ? AND kind IN ('private','community') AND status = 'confirmed'",
    inquiryId,
  ).catch(() => null);
  return (r?.n ?? 0) > 0;
}

/** True when the partnership still has a proposed or confirmed visit (it must not be deleted/purged). */
export async function hasActiveVisits(env: Env, partnerId: string): Promise<boolean> {
  const r = await one<{ n: number }>(
    env,
    "SELECT COUNT(*) AS n FROM visits WHERE partner_id = ? AND status IN ('proposed','confirmed')",
    partnerId,
  );
  return (r?.n ?? 0) > 0;
}

/**
 * SQL fragment (for `inquiries`) protecting records that still matter to the schedule: a customer with a
 * requested/confirmed appointment, or a partnership with a proposed/confirmed visit, is never aged out.
 */
export const KEEP_SCHEDULED_SQL =
  `NOT EXISTS (SELECT 1 FROM appointments a WHERE a.inquiry_id = inquiries.id AND a.status IN ('requested','confirmed'))` +
  ` AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.partner_id = inquiries.id AND v.status IN ('proposed','confirmed'))`;

/**
 * Scheduled cleanup (called by purgeExpired).
 *  - Every mode: status links stop working STATUS_LINK_DAYS after the visit ends (token hash cleared).
 *  - `cutoff` set (days mode): terminal appointments (completed/canceled/not_proceeding), past blocks and
 *    terminal visits (completed/closed/canceled) older than the cutoff are deleted. Requested/confirmed
 *    appointments and proposed/confirmed visits are NEVER deleted because of age.
 */
export async function purgeScheduling(
  env: Env,
  nowIso: string,
  cutoff: string | null,
): Promise<void> {
  const linkCutoff = new Date(
    new Date(nowIso).getTime() - STATUS_LINK_DAYS * 86_400_000,
  ).toISOString();
  await env.DB.prepare(
    "UPDATE appointments SET token_hash = NULL WHERE token_hash IS NOT NULL AND end_at < ?",
  )
    .bind(linkCutoff)
    .run();
  if (!cutoff) return;
  await env.DB.batch([
    env.DB.prepare(
      `DELETE FROM appointments WHERE visit_id IN (SELECT id FROM visits WHERE status IN ('completed','closed','canceled')
         AND updated_at < ? AND end_at < ?
         AND NOT EXISTS (SELECT 1 FROM appointments x WHERE x.visit_id = visits.id AND x.status IN ('requested','confirmed')))`,
    ).bind(cutoff, cutoff),
    env.DB.prepare(
      `DELETE FROM visits WHERE status IN ('completed','closed','canceled') AND updated_at < ? AND end_at < ?
         AND NOT EXISTS (SELECT 1 FROM appointments x WHERE x.visit_id = visits.id)`,
    ).bind(cutoff, cutoff),
    env.DB.prepare(
      `DELETE FROM appointments WHERE visit_id IS NULL AND status IN ('completed','canceled','not_proceeding')
         AND updated_at < ? AND end_at < ?`,
    ).bind(cutoff, cutoff),
    env.DB.prepare("DELETE FROM appointments WHERE kind = 'block' AND end_at < ?").bind(cutoff),
  ]);
}
