/**
 * Customer Opportunities (owner only). Computed on access from bounded, indexed queries; nothing is sent,
 * scheduled or stored about a customer beyond ids, reason keys and dates (migration 0008).
 *
 * Cost note: one request runs a FIXED number of queries (settings, 3 record queries, quotes, appointments,
 * visits, owner states, restrictions) whatever the dataset size. Each is capped (CANDIDATE_CAP rows, newest
 * first), so the cost per render is bounded; a database beyond the caps drops the OLDEST candidates first.
 * The engine itself is pure and linear in the number of candidate records.
 *
 * Auth, CSRF and origin checks are done by index.ts before this module is reached (same as every
 * /api/owner route); a staging reviewer or anonymous caller never gets here.
 */
import { todayInGeorgia } from "../../src/shared/georgia-date";
import {
  DEFAULT_OPPORTUNITY_SETTINGS,
  OPPORTUNITY_API,
  OPPORTUNITY_CATEGORIES,
  OPPORTUNITY_FILTERS,
  isSettingsValid,
  type OpportunityFilter,
  type OpportunityList,
  type OpportunitySettings,
  type OpportunityState,
} from "../../src/shared/opportunities";
import {
  cardsForFilter,
  countCards,
  daysBetween,
  evaluateOpportunities,
  isIsoDate,
} from "../../src/shared/opportunities-engine";
import { REF_RE } from "../../src/shared/outbound";
import toolkitPack from "../../src/features/toolkit/clients/bobs-mobile-detail/pack.json";
import { fail, HttpError, json, readJson } from "./http";
import { getSetting, putSetting } from "./settings";
import type { EngineRecord } from "../../src/shared/opportunities";
import type { Env } from "./types";

/** Max rows per candidate query (newest first). Documented bound, see the module note. */
export const CANDIDATE_CAP = 2000;
const STATE_CAP = 10_000;
const PAGE_DEFAULT = 20;
const PAGE_MAX = 50;
const MAX_SNOOZE_DAYS = 366;
const SETTINGS_KEY = "opportunity_settings";

export interface OppDeps {
  now?: (() => Date) | undefined;
}

/* ------------------------------------------------------------------ settings */

export async function getOpportunitySettings(env: Env): Promise<OpportunitySettings> {
  const raw = await getSetting(env, SETTINGS_KEY);
  if (!raw) return structuredClone(DEFAULT_OPPORTUNITY_SETTINGS);
  try {
    const v: unknown = JSON.parse(raw);
    return isSettingsValid(v)
      ? normalizeSettings(v)
      : structuredClone(DEFAULT_OPPORTUNITY_SETTINGS);
  } catch {
    return structuredClone(DEFAULT_OPPORTUNITY_SETTINGS);
  }
}

/** Keeps only the known fields (a validated body may carry extras). */
function normalizeSettings(s: OpportunitySettings): OpportunitySettings {
  return {
    returningDays: s.returningDays,
    maintenanceDays: s.maintenanceDays,
    quoteDays: s.quoteDays,
    partnerDays: s.partnerDays,
    reviewWindowDays: s.reviewWindowDays,
    referralMinJobs: s.referralMinJobs,
    enabled: Object.fromEntries(
      OPPORTUNITY_CATEGORIES.map((c) => [c, s.enabled[c]]),
    ) as OpportunitySettings["enabled"],
  };
}

/* ------------------------------------------------------------------ review destination */

/**
 * The review destination is the one the Promote Your Business review-request tool uses
 * (`business.reviewUrl` in the toolkit pack). Empty or not an https link => not configured.
 */
export function reviewUrl(): string {
  const url = (toolkitPack as { business?: { reviewUrl?: string } }).business?.reviewUrl ?? "";
  return /^https:\/\/[^\s]+$/i.test(url.trim()) ? url.trim() : "";
}

export const reviewLinkConfigured = (): boolean => !!reviewUrl();

/* ------------------------------------------------------------------ queries */

interface InqRow {
  id: string;
  kind: "quote" | "partnership";
  status: string;
  name: string;
  phone_norm: string;
  email_norm: string;
  follow_up_date: string | null;
  completed_service: string | null;
  completed_amount_cents: number | null;
  completed_on: string | null;
  pref: string | null;
  vehicle: string | null;
  recurring: number | null;
  addl: number | null;
  org: string | null;
  partner_stage: string | null;
}

const SELECT_INQ = `SELECT id, kind, status, name, phone_norm, email_norm, follow_up_date, completed_service,
  completed_amount_cents, completed_on, partner_stage,
  CASE WHEN json_valid(details) THEN json_extract(details, '$.contactPreference') END AS pref,
  CASE WHEN json_valid(details) THEN json_extract(details, '$.makeModel') END AS vehicle,
  CASE WHEN json_valid(details) THEN json_extract(details, '$.recurring') END AS recurring,
  CASE WHEN json_valid(details) THEN json_extract(details, '$.additionalVehicle') END AS addl,
  CASE WHEN json_valid(details) THEN json_extract(details, '$.org') END AS org
  FROM inquiries`;

const toLocalDate = (iso: string | null | undefined): string | undefined => {
  if (!iso) return undefined;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? undefined : todayInGeorgia(d);
};

async function rows<T>(env: Env, sql: string, ...args: unknown[]): Promise<T[]> {
  const r = await env.DB.prepare(sql)
    .bind(...args)
    .all<T>();
  return r.results ?? [];
}

interface Loaded {
  records: EngineRecord[];
  state: Record<string, { state: OpportunityState; untilDate?: string }>;
}

async function load(env: Env, today: string): Promise<Loaded> {
  const [completed, open, partners, quotes, appts, visits, states, restricted] = await Promise.all([
    rows<InqRow>(
      env,
      `${SELECT_INQ} WHERE kind = 'quote' AND status = 'completed' AND completed_on IS NOT NULL ORDER BY created_at DESC LIMIT ?`,
      CANDIDATE_CAP,
    ),
    rows<InqRow>(
      env,
      `${SELECT_INQ} WHERE kind = 'quote' AND status IN ('new','contacted','quoted','agreed') ORDER BY created_at DESC LIMIT ?`,
      CANDIDATE_CAP,
    ),
    rows<InqRow>(
      env,
      `${SELECT_INQ} WHERE kind = 'partnership' AND status <> 'closed' ORDER BY created_at DESC LIMIT ?`,
      CANDIDATE_CAP,
    ),
    rows<{ inquiry_id: string; final_cents: number | null; communicated_at: string }>(
      env,
      `SELECT inquiry_id, final_cents, communicated_at FROM quotes
         WHERE status = 'communicated' AND communicated_at IS NOT NULL ORDER BY communicated_at DESC LIMIT ?`,
      CANDIDATE_CAP,
    ),
    // Active appointments only. A cancelled / not-proceeding one never resolves anything by itself.
    rows<{ inquiry_id: string; up: number; maint: number; saved: string }>(
      env,
      `SELECT inquiry_id,
         MAX(CASE WHEN local_date >= ?1 THEN 1 ELSE 0 END) AS up,
         MAX(CASE WHEN local_date >= ?1 AND service LIKE '%maintenance%' THEN 1 ELSE 0 END) AS maint,
         MAX(created_at) AS saved
       FROM appointments
       WHERE inquiry_id IS NOT NULL AND kind IN ('private','community') AND status IN ('requested','confirmed')
       GROUP BY inquiry_id LIMIT ?2`,
      today,
      STATE_CAP,
    ),
    rows<{ partner_id: string; last_done: string | null; upcoming: number }>(
      env,
      `SELECT partner_id,
         MAX(CASE WHEN status = 'completed' THEN local_date END) AS last_done,
         MAX(CASE WHEN status IN ('proposed','confirmed') AND local_date >= ? THEN 1 ELSE 0 END) AS upcoming
       FROM visits GROUP BY partner_id LIMIT ?`,
      today,
      STATE_CAP,
    ),
    rows<{ key: string; state: OpportunityState; until_date: string | null }>(
      env,
      "SELECT key, state, until_date FROM opportunity_state LIMIT ?",
      STATE_CAP,
    ),
    rows<{ inquiry_id: string }>(
      env,
      "SELECT inquiry_id FROM opportunity_restriction LIMIT ?",
      STATE_CAP,
    ),
  ]);
  const q = new Map(quotes.map((r) => [r.inquiry_id, r]));
  const a = new Map(appts.map((r) => [r.inquiry_id, r]));
  const v = new Map(visits.map((r) => [r.partner_id, r]));
  const restr = new Set(restricted.map((r) => r.inquiry_id));
  const seen = new Set<string>();
  const records: EngineRecord[] = [];
  for (const r of [...completed, ...open, ...partners]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    const partnership = r.kind === "partnership";
    const ap = a.get(r.id);
    const qt = q.get(r.id);
    const pv = v.get(r.id);
    const pref = r.pref === "call" || r.pref === "text" || r.pref === "email" ? r.pref : undefined;
    const rec: EngineRecord = {
      id: r.id,
      kind: r.kind,
      status: r.status,
      name: partnership ? (r.org ?? "").trim() || r.name : r.name,
      phoneNorm: r.phone_norm,
      emailNorm: r.email_norm,
      hasPhone: r.phone_norm !== "",
      hasEmail: r.email_norm !== "",
      vehicle: partnership ? "" : (r.vehicle ?? "").trim(),
      hasUpcomingAppointment: !!ap?.up,
      hasUpcomingMaintenanceAppointment: !!ap?.maint,
      restricted: restr.has(r.id),
    };
    if (pref) rec.contactPreference = pref;
    if (r.follow_up_date) rec.followUpDate = r.follow_up_date;
    if (ap) {
      const saved = toLocalDate(ap.saved);
      if (saved) rec.appointmentOnOrAfter = saved;
    }
    if (!partnership) {
      if (r.status === "completed" && isIsoDate(r.completed_on)) {
        rec.completedOn = r.completed_on;
        if (r.completed_service) rec.completedService = r.completed_service;
        rec.completedAmountCents = r.completed_amount_cents;
      }
      if (qt) {
        const on = toLocalDate(qt.communicated_at);
        if (on) {
          rec.quoteCommunicatedOn = on;
          rec.quoteAmountCents = qt.final_cents;
        }
      }
      if (r.recurring === 1) rec.recurringInterest = true;
      if (r.addl === 1) rec.additionalVehicleInterest = true;
    } else {
      if (pv?.last_done) rec.lastCompletedVisitOn = pv.last_done;
      rec.hasUpcomingVisit = !!pv?.upcoming;
      rec.partnershipEnded = r.partner_stage === "not_proceeding";
    }
    records.push(rec);
  }
  const state: Loaded["state"] = {};
  for (const s of states)
    state[s.key] = { state: s.state, ...(s.until_date ? { untilDate: s.until_date } : {}) };
  return { records, state };
}

/** Full evaluation for "now". Persists keys that a saved appointment resolved (best effort, idempotent). */
async function compute(env: Env, now: Date) {
  const today = todayInGeorgia(now);
  const [settings, loaded] = await Promise.all([getOpportunitySettings(env), load(env, today)]);
  const res = evaluateOpportunities({
    today,
    records: loaded.records,
    state: { byKey: loaded.state },
    settings,
    reviewLinkConfigured: reviewLinkConfigured(),
  });
  if (res.resolvedKeys.length) {
    try {
      await env.DB.batch(
        res.resolvedKeys.map((k) => {
          const [category, inquiryId] = k.split(":") as [string, string];
          return env.DB.prepare(
            `INSERT INTO opportunity_state (key, inquiry_id, category, state, until_date, request_id, updated_at)
             VALUES (?, ?, ?, 'resolved', NULL, NULL, ?)
             ON CONFLICT(key) DO UPDATE SET state = 'resolved', until_date = NULL, updated_at = excluded.updated_at
               WHERE opportunity_state.state = 'snoozed'`,
          ).bind(k, inquiryId, category, now.toISOString());
        }),
      );
    } catch {
      /* the list is still correct for this request; the next one retries */
    }
  }
  return { today, settings, cards: res.cards };
}

export async function listOpportunities(
  env: Env,
  now: Date,
  filter: OpportunityFilter,
  limit: number,
  offset: number,
): Promise<OpportunityList> {
  const { cards, settings } = await compute(env, now);
  const counts = countCards(cards);
  const subset = cardsForFilter(cards, filter);
  const page = subset.slice(offset, offset + limit);
  return {
    cards: page,
    counts,
    nextCursor: offset + limit < subset.length ? String(offset + limit) : null,
    settings,
  };
}

export async function opportunityTotal(env: Env, now: Date): Promise<number> {
  return (await compute(env, now)).cards.length;
}

/* ------------------------------------------------------------------ owner actions */

const KEY_RE =
  /^(returning|maintenance|quote|vehicle|partner|review|referral):((?:Q|P)M?-[A-Z0-9]{8}):(\d{4}-\d{2}-\d{2})$/;
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const TERMINAL = new Set(["dismissed", "reached_out", "resolved"]);

interface StateRow {
  key: string;
  state: string;
  until_date: string | null;
  request_id: string | null;
}

async function exists(env: Env, id: string): Promise<boolean> {
  return !!(await env.DB.prepare("SELECT 1 AS x FROM inquiries WHERE id = ?")
    .bind(id)
    .first<{ x: number }>());
}

const invalid = (...fields: string[]) =>
  json(
    {
      ok: false,
      error: { code: "invalid", message: "Please check the highlighted fields.", fields },
    },
    422,
  );

async function act(env: Env, body: unknown, now: Date): Promise<Response> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const key = typeof b["key"] === "string" ? b["key"] : "";
  const action = b["action"];
  const requestId = typeof b["requestId"] === "string" ? b["requestId"] : "";
  const km = KEY_RE.exec(key);
  if (!km || !isIsoDate(km[3])) return invalid("key");
  if (action !== "reached_out" && action !== "snooze" && action !== "dismiss")
    return invalid("action");
  if (!REQUEST_ID_RE.test(requestId)) return invalid("requestId");
  const today = todayInGeorgia(now);
  let until: string | null = null;
  const rawUntil = b["untilDate"];
  if (action === "snooze" || (action === "reached_out" && rawUntil !== undefined)) {
    if (!isIsoDate(rawUntil)) return invalid("untilDate");
    // Never in the past (Georgia date), and no more than a year ahead.
    if (rawUntil < today || daysBetween(today, rawUntil) > MAX_SNOOZE_DAYS)
      return invalid("untilDate");
    until = rawUntil;
  }
  const [, category, inquiryId] = km as unknown as [string, string, string];
  if (!(await exists(env, inquiryId))) return fail(404, "not_found", "Not found.");
  const state =
    action === "snooze" ? "snoozed" : action === "dismiss" ? "dismissed" : "reached_out";
  // One statement: a repeat of the same request, or any action on a key already dismissed / reached out /
  // resolved, changes nothing (so a late duplicate can never undo a decision).
  await env.DB.prepare(
    `INSERT INTO opportunity_state (key, inquiry_id, category, state, until_date, request_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET state = excluded.state, until_date = excluded.until_date,
       request_id = excluded.request_id, updated_at = excluded.updated_at
       WHERE opportunity_state.state = 'snoozed' AND COALESCE(opportunity_state.request_id, '') <> excluded.request_id`,
  )
    .bind(key, inquiryId, category, state, until, requestId, now.toISOString())
    .run();
  const row = await env.DB.prepare(
    "SELECT key, state, until_date, request_id FROM opportunity_state WHERE key = ?",
  )
    .bind(key)
    .first<StateRow>();
  return json({
    ok: true,
    key,
    state: row?.state ?? state,
    ...(row?.until_date ? { untilDate: row.until_date } : {}),
    applied: row?.request_id === requestId,
  });
}

async function restrict(env: Env, body: unknown, now: Date): Promise<Response> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const id = typeof b["inquiryId"] === "string" ? b["inquiryId"] : "";
  if (!REF_RE.test(id)) return invalid("inquiryId");
  if (typeof b["restricted"] !== "boolean") return invalid("restricted");
  if (!(await exists(env, id))) return fail(404, "not_found", "Not found.");
  if (b["restricted"])
    await env.DB.prepare(
      "INSERT INTO opportunity_restriction (inquiry_id, created_at) VALUES (?, ?) ON CONFLICT(inquiry_id) DO NOTHING",
    )
      .bind(id, now.toISOString())
      .run();
  else
    await env.DB.prepare("DELETE FROM opportunity_restriction WHERE inquiry_id = ?").bind(id).run();
  return json({ ok: true, inquiryId: id, restricted: b["restricted"] });
}

/* ------------------------------------------------------------------ routes */

export async function ownerOpportunities(
  req: Request,
  env: Env,
  deps: OppDeps,
  path: string,
  url: URL,
): Promise<Response | null> {
  if (!path.startsWith(OPPORTUNITY_API.list)) return null;
  const now = deps.now?.() ?? new Date();
  const m = req.method;
  try {
    if (path === OPPORTUNITY_API.list && m === "GET") {
      const sp = url.searchParams;
      const f = sp.get("filter") ?? "all";
      if (!(OPPORTUNITY_FILTERS as readonly string[]).includes(f))
        return fail(400, "invalid_filter", "Unknown filter.");
      const lim = sp.has("limit") ? Number(sp.get("limit")) : PAGE_DEFAULT;
      if (!Number.isInteger(lim) || lim < 1 || lim > PAGE_MAX)
        return fail(400, "invalid", "The page size was not valid.");
      const c = sp.get("cursor");
      const off = c === null ? 0 : /^\d{1,6}$/.test(c) ? Number(c) : -1;
      if (off < 0) return fail(400, "invalid", "The page cursor was not valid.");
      return json({
        ok: true,
        ...(await listOpportunities(env, now, f as OpportunityFilter, lim, off)),
      });
    }
    if (path === OPPORTUNITY_API.summary && m === "GET")
      return json({ ok: true, total: await opportunityTotal(env, now) });
    if (path === OPPORTUNITY_API.action && m === "POST")
      return await act(env, await readJson(req, 2 * 1024), now);
    if (path === OPPORTUNITY_API.restriction) {
      if (m === "GET") {
        const id = url.searchParams.get("inquiryId") ?? "";
        if (!REF_RE.test(id)) return invalid("inquiryId");
        const r = await env.DB.prepare(
          "SELECT 1 AS x FROM opportunity_restriction WHERE inquiry_id = ?",
        )
          .bind(id)
          .first<{ x: number }>();
        return json({ ok: true, inquiryId: id, restricted: !!r });
      }
      if (m === "POST" || m === "PUT") return await restrict(env, await readJson(req, 1024), now);
    }
    if (path === OPPORTUNITY_API.settings) {
      if (m === "GET") return json({ ok: true, settings: await getOpportunitySettings(env) });
      if (m === "PUT") {
        const b = await readJson(req, 2 * 1024);
        if (!isSettingsValid(b)) return invalid("settings");
        const settings = normalizeSettings(b);
        await putSetting(env, SETTINGS_KEY, JSON.stringify(settings), now);
        return json({ ok: true, settings });
      }
    }
  } catch (e) {
    if (e instanceof HttpError)
      return fail(
        e.status,
        e.status === 413 || e.status === 415 || e.status === 400 ? "invalid" : e.code,
        "The request was not valid.",
      );
    throw e;
  }
  return null;
}

/* ------------------------------------------------------------------ lifecycle */

/** Removes a deleted record's opportunity state and restriction (fallback path; the normal delete batches these). */
export async function cleanupOpportunities(env: Env, id: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM opportunity_state WHERE inquiry_id = ?").bind(id),
    env.DB.prepare("DELETE FROM opportunity_restriction WHERE inquiry_id = ?").bind(id),
  ]);
}

/** Scheduled safety net: rows whose record no longer exists are removed. */
export async function sweepOpportunityOrphans(env: Env): Promise<void> {
  await env.DB.batch([
    env.DB.prepare(
      "DELETE FROM opportunity_state WHERE inquiry_id NOT IN (SELECT id FROM inquiries)",
    ),
    env.DB.prepare(
      "DELETE FROM opportunity_restriction WHERE inquiry_id NOT IN (SELECT id FROM inquiries)",
    ),
  ]);
}
