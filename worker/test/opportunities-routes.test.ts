// @vitest-environment node
/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_OPPORTUNITY_SETTINGS } from "../../src/shared/opportunities";
import { handle } from "../src/index";
import { purgeExpired } from "../src/inquiries";
import { REQUIRED_SCHEMA } from "../src/schema";
import type { Env } from "../src/types";
import { makeDb } from "./d1-shim";

// All people, phones and emails below are fictional.
const ORIGIN = "https://bobs.example";
type Raw = {
  exec(s: string): void;
  prepare(s: string): {
    all(...a: unknown[]): any[];
    get(...a: unknown[]): any;
    run(...a: unknown[]): any;
  };
};
let env: Env;
const raw = () => (env.DB as unknown as { raw: Raw }).raw;
const one = (sql: string, ...a: unknown[]) =>
  raw()
    .prepare(sql)
    .get(...a);
const count = (t: string, where = "1") =>
  one(`SELECT COUNT(*) n FROM ${t} WHERE ${where}`).n as number;

/** The test clock: 10:00 in Georgia on 2026-12-09. */
let NOW = new Date("2026-12-09T15:00:00.000Z");
const deps = () => ({ now: () => NOW });

beforeEach(() => {
  NOW = new Date("2026-12-09T15:00:00.000Z");
  env = {
    DB: makeDb(),
    ALLOWED_ORIGIN: ORIGIN,
    ENVIRONMENT: "local",
    DEV_OWNER_EMAIL: "owner@example.com",
  };
  seq = 0;
});

let seq = 0;
const rid = () => `req-${++seq}-${Math.random().toString(36).slice(2, 10)}`;

async function call(method: string, path: string, body?: unknown, e: Env = env, csrf = true) {
  const headers: Record<string, string> = {};
  if (method !== "GET" && csrf)
    Object.assign(headers, {
      origin: ORIGIN,
      "x-requested-with": "manager",
      "content-type": "application/json",
    });
  const res = await handle(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    }),
    e,
    deps(),
  );
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, json: JSON.parse(text) as any };
}
const list = (q = "") => call("GET", `/api/owner/opportunities${q}`);
const act = (key: string, action: string, extra: Record<string, unknown> = {}) =>
  call("POST", "/api/owner/opportunities/action", { key, action, requestId: rid(), ...extra });

/* ------------------------------------------------------------------ fixtures */

const day = (offset: number) =>
  new Date(Date.UTC(2026, 11, 9) + offset * 86_400_000).toISOString().slice(0, 10);

let n = 0;
interface Inq {
  id?: string;
  kind?: string;
  status?: string;
  name?: string;
  phone?: string;
  email?: string;
  completedOn?: string | null;
  details?: object;
  followUp?: string | null;
  stage?: string | null;
  createdAt?: string;
  updatedAt?: string;
}
function addInq(o: Inq = {}): string {
  n++;
  const id = o.id ?? `Q-${String(n).padStart(8, "0")}`;
  const phone = o.phone ?? "(770) 555-0100";
  const digits = phone.replace(/\D/g, "");
  raw()
    .prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at,
         phone_norm, email_norm, completed_on, completed_service, completed_amount_cents, follow_up_date, partner_stage)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
    .run(
      id,
      `sub-${id}`,
      o.kind ?? "quote",
      o.status ?? "new",
      o.name ?? "Jordan Rivers",
      phone,
      o.email ?? "",
      "Dallas, GA",
      JSON.stringify(o.details ?? {}),
      o.createdAt ?? "2026-01-01T00:00:00Z",
      o.updatedAt ?? "2026-01-01T00:00:00Z",
      digits.length === 11 ? digits.slice(1) : digits,
      (o.email ?? "").toLowerCase(),
      o.completedOn ?? null,
      o.completedOn ? "Interior refresh" : null,
      o.completedOn ? 15000 : null,
      o.followUp ?? null,
      o.stage ?? null,
    );
  return id;
}
const addDone = (daysAgo: number, o: Inq = {}) =>
  addInq({ status: "completed", completedOn: day(-daysAgo), ...o });
function addQuote(
  id: string,
  o: { status?: string; at?: string | null; cents?: number | null } = {},
) {
  raw()
    .prepare(
      `INSERT INTO quotes (inquiry_id, status, final_cents, communicated_at, created_at, updated_at) VALUES (?,?,?,?,?,?)`,
    )
    .run(
      id,
      o.status ?? "communicated",
      o.cents === undefined ? 18000 : o.cents,
      o.at === undefined ? "2026-11-01T15:00:00Z" : o.at,
      "t",
      "t",
    );
}
function addAppt(
  inquiryId: string,
  o: { status?: string; localDate?: string; createdAt?: string; service?: string } = {},
) {
  n++;
  const d = o.localDate ?? day(5);
  raw()
    .prepare(
      `INSERT INTO appointments (id, kind, status, inquiry_id, start_at, end_at, local_date, service, public_ref, created_at, updated_at)
       VALUES (?, 'private', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      `A-${String(n).padStart(8, "0")}`,
      o.status ?? "confirmed",
      inquiryId,
      `${d}T14:00:00.000Z`,
      `${d}T16:00:00.000Z`,
      d,
      o.service ?? "Interior refresh",
      `BMD-${n}`,
      o.createdAt ?? NOW.toISOString(),
      NOW.toISOString(),
    );
  return `A-${String(n).padStart(8, "0")}`;
}
const cards = (r: { json: any }) => r.json.cards as any[];
const keyOf = (c: any) => c.primary.key as string;

/* ================================================================================================ */

describe("schema and migration 0008", () => {
  it("REQUIRED_SCHEMA is 8 and a fresh database is at 8", () => {
    expect(REQUIRED_SCHEMA).toBe(8);
    expect(one("SELECT version v FROM schema_meta").v).toBe(8);
  });

  it("upgrade from schema 7 keeps every record, adds the tables empty, backfills nothing", () => {
    const db = makeDb("0007");
    db.raw.exec(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, owner_note, created_at, updated_at, phone_norm, completed_on)
       VALUES ('Q-AAAAAAAA','s1','quote','completed','Jordan Rivers','(770) 555-0100','j@example.com','GA','{"recurring":true}','keep me','2026-01-01T00:00:00Z','2026-01-01T00:00:00Z','7705550100','2026-02-01');
       INSERT INTO quotes (inquiry_id, status, final_cents, communicated_at, created_at, updated_at) VALUES ('Q-AAAAAAAA','communicated',9000,'2026-01-05T00:00:00Z','t','t');
       INSERT INTO audit_log (at, action, ref) VALUES ('t','delete_inquiry','Q-ZZZZZZZZ');
       INSERT INTO settings (key, value, updated_at) VALUES ('retention_mode','days','t');`,
    );
    const before = db.raw.prepare("SELECT * FROM inquiries").all();
    db.raw.exec(readFileSync("worker/migrations/0008_opportunities.sql", "utf8"));
    expect(db.raw.prepare("SELECT * FROM inquiries").all()).toEqual(before);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM quotes").get() as any).n).toBe(1);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM audit_log").get() as any).n).toBe(1);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM settings").get() as any).n).toBe(1);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM opportunity_state").get() as any).n).toBe(0);
    expect((db.raw.prepare("SELECT COUNT(*) n FROM opportunity_restriction").get() as any).n).toBe(
      0,
    );
    expect((db.raw.prepare("SELECT version v FROM schema_meta").get() as any).v).toBe(8);
  });

  it("constrains the state column and rolls back cleanly (records kept)", () => {
    expect(() =>
      raw().exec(
        "INSERT INTO opportunity_state (key, inquiry_id, category, state, updated_at) VALUES ('k','Q-AAAAAAAA','returning','bogus','t')",
      ),
    ).toThrow();
    addInq({ id: "Q-AAAAAAAA" });
    raw().exec(readFileSync("worker/migrations/rollback/0008_down.sql", "utf8"));
    expect(() => raw().prepare("SELECT * FROM opportunity_state").all()).toThrow();
    expect(one("SELECT version v FROM schema_meta").v).toBe(7);
    expect(count("inquiries")).toBe(1);
  });

  it("a schema-8 Worker answers 503 on a schema-7 database and stores nothing", async () => {
    env.DB = makeDb("0007");
    const r = await call("GET", "/api/owner/opportunities");
    expect(r.status).toBe(503);
    expect(r.text).toContain("schema_outdated");
  });
});

describe("auth", () => {
  it("anonymous is refused (401) on every opportunity route, reads and writes", async () => {
    const anon: Env = { DB: env.DB, ALLOWED_ORIGIN: ORIGIN };
    const paths: [string, string][] = [
      ["GET", "/api/owner/opportunities"],
      ["GET", "/api/owner/opportunities/summary"],
      ["POST", "/api/owner/opportunities/action"],
      ["GET", "/api/owner/opportunities/restriction?inquiryId=Q-AAAAAAAA"],
      ["POST", "/api/owner/opportunities/restriction"],
      ["GET", "/api/owner/opportunities/settings"],
      ["PUT", "/api/owner/opportunities/settings"],
    ];
    for (const [m, p] of paths) {
      const r = await call(m, p, m === "GET" ? undefined : {}, anon);
      expect(r.status, `${m} ${p}`).toBe(401);
    }
    expect(count("opportunity_state") + count("opportunity_restriction")).toBe(0);
  });

  it("writes need the same Origin / X-Requested-With protection as other owner routes", async () => {
    const r = await call(
      "POST",
      "/api/owner/opportunities/restriction",
      { inquiryId: "Q-AAAAAAAA", restricted: true },
      env,
      false,
    );
    expect(r.status).toBe(403);
    const s = await call(
      "PUT",
      "/api/owner/opportunities/settings",
      DEFAULT_OPPORTUNITY_SETTINGS,
      env,
      false,
    );
    expect(s.status).toBe(403);
  });

  it("responses are never cached and unknown opportunity paths are 404", async () => {
    const r = await list();
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect((await call("GET", "/api/owner/opportunities/nope")).status).toBe(404);
  });
});

describe("list: returning, quote, appointments", () => {
  it("empty database: no cards, zero counts, default settings, summary 0", async () => {
    const r = await list();
    expect(r.status).toBe(200);
    expect(r.json).toEqual({
      ok: true,
      cards: [],
      counts: { all: 0, returning: 0, quote: 0, maintenance: 0, other: 0 },
      nextCursor: null,
      settings: DEFAULT_OPPORTUNITY_SETTINGS,
    });
    expect((await call("GET", "/api/owner/opportunities/summary")).json).toEqual({
      ok: true,
      total: 0,
    });
  });

  it("completed 89 days ago: nothing; 90: a card; summary counts it", async () => {
    addDone(89);
    expect(cards(await list())).toHaveLength(0);
    const id = addDone(90, { name: "Sam Lee", phone: "(770) 555-0111" });
    const r = await list();
    expect(cards(r)).toHaveLength(1);
    expect(keyOf(cards(r)[0])).toBe(`returning:${id}:${day(-90)}`);
    expect(cards(r)[0].methods).toEqual(["call", "text"]);
    expect(r.json.counts).toMatchObject({ all: 1, returning: 1 });
    expect((await call("GET", "/api/owner/opportunities/summary")).json.total).toBe(1);
  });

  it("incomplete, closed and date-less records never trigger it", async () => {
    addInq({ status: "agreed", completedOn: day(-200) });
    addInq({ status: "closed", completedOn: day(-200) });
    addInq({ status: "completed", completedOn: null });
    addInq({ status: "completed", completedOn: "2026-02-30" });
    expect(cards(await list())).toHaveLength(0);
  });

  it("the newest completed job supersedes the old one", async () => {
    await call("PUT", "/api/owner/opportunities/settings", {
      ...DEFAULT_OPPORTUNITY_SETTINGS,
      referralMinJobs: 5,
    });
    addDone(300, { id: "Q-AAAAAAAA" });
    addDone(20, { id: "Q-BBBBBBBB" });
    expect(cards(await list())).toHaveLength(0);
  });

  it("a provided quote appears after quoteDays with the communicated price; a draft never", async () => {
    const q = addInq({ status: "quoted", name: "Quinn Park", phone: "(770) 555-0122" });
    addQuote(q, { at: "2026-12-02T15:00:00Z", cents: 18000 });
    const d = addInq({ status: "quoted", name: "Drew Hall", phone: "(770) 555-0133" });
    addQuote(d, { status: "draft", at: null, cents: 25000 });
    const r = await list("?filter=quote");
    expect(cards(r)).toHaveLength(1);
    expect(cards(r)[0]).toMatchObject({ quoteAmountCents: 18000, name: "Quinn Park" });
    expect(keyOf(cards(r)[0])).toBe(`quote:${q}:2026-12-02`);
  });

  it("completed, closed quotes are excluded and an appointment suppresses the quote", async () => {
    for (const status of ["completed", "closed"]) {
      const id = addInq({ status, name: status, phone: `(770) 555-02${status.length}0` });
      addQuote(id);
    }
    const booked = addInq({ status: "quoted", name: "Booked Bo", phone: "(770) 555-0300" });
    addQuote(booked);
    addAppt(booked);
    expect(cards(await list("?filter=quote"))).toHaveLength(0);
  });

  it("an equivalent future follow-up prevents a duplicate; unrelated follow-ups are never touched", async () => {
    const q = addInq({ status: "quoted", followUp: day(3) });
    addQuote(q);
    const other = addInq({
      status: "new",
      name: "Other",
      phone: "(770) 555-0400",
      followUp: day(2),
    });
    expect(cards(await list())).toHaveLength(0);
    expect(one("SELECT follow_up_date d FROM inquiries WHERE id = ?", q).d).toBe(day(3));
    expect(one("SELECT follow_up_date d FROM inquiries WHERE id = ?", other).d).toBe(day(2));
  });

  it("an existing appointment suppresses returning; a CANCELLED one does not", async () => {
    const j = addDone(100);
    const a = addAppt(j);
    expect(cards(await list())).toHaveLength(0);
    raw().prepare("UPDATE appointments SET status = 'canceled' WHERE id = ?").run(a);
    // it was observed while active, so it resolved the reason for good (see the next test)
    expect(one("SELECT state FROM opportunity_state WHERE inquiry_id = ?", j).state).toBe(
      "resolved",
    );
  });

  it("a cancelled appointment alone (never saved while the owner looked) does not resolve", async () => {
    const j = addDone(100);
    addAppt(j, { status: "canceled" });
    expect(cards(await list())).toHaveLength(1);
    expect(count("opportunity_state")).toBe(0);
  });

  it("a resolved reason is not restored by cancelling the appointment, but a new job is offered again", async () => {
    const j = addDone(100);
    const a = addAppt(j);
    await list(); // resolves
    raw().prepare("UPDATE appointments SET status = 'canceled' WHERE id = ?").run(a);
    expect(cards(await list())).toHaveLength(0);
    expect(cards(await call("GET", "/api/owner/opportunities?filter=returning"))).toHaveLength(0);
    raw().prepare("UPDATE inquiries SET completed_on = ? WHERE id = ?").run(day(-95), j);
    expect(cards(await list())).toHaveLength(1); // a new completion date is a new key
  });

  it("a maintenance wish merges into the returning card; a maintenance appointment suppresses it", async () => {
    const j = addDone(45, { details: { recurring: true } });
    const r = await list();
    expect(cards(r)).toHaveLength(1);
    expect(cards(r)[0].primary.category).toBe("maintenance");
    expect(r.json.counts.maintenance).toBe(1);
    addAppt(j, { service: "Maintenance wash" });
    expect(cards(await list())).toHaveLength(0);
  });

  it("additional vehicle", async () => {
    addDone(5, { details: { additionalVehicle: true } });
    const r = await list("?filter=other");
    expect(cards(r)).toHaveLength(1);
    expect(cards(r)[0].primary.category).toBe("vehicle");
  });

  it("referral: only with enough completed jobs and always last", async () => {
    addDone(5, { id: "Q-AAAAAAAA" });
    expect(cards(await list())).toHaveLength(0);
    addDone(8, { id: "Q-BBBBBBBB" });
    const r = await list();
    expect(cards(r)[0].primary.category).toBe("referral");
  });

  it("review: hidden while no review destination is configured", async () => {
    addDone(1);
    expect(cards(await list())).toHaveLength(0);
  });
});

describe("community partners", () => {
  const partner = (o: Inq = {}) =>
    addInq({
      id: "PM-AAAAAAAA",
      kind: "partnership",
      status: "agreed",
      name: "Pat Manager",
      details: { org: "Maple Court Apartments" },
      ...o,
    });
  const visit = (status: string, date: string, id = "V-AAAAAAAA") =>
    raw()
      .prepare(
        `INSERT INTO visits (id, public_id, partner_id, status, local_date, start_at, end_at, deadline_at, service_json, slots_json, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,'{}','[]','t','t')`,
      )
      .run(
        id,
        `pub-${id}`,
        "PM-AAAAAAAA",
        status,
        date,
        `${date}T14:00:00.000Z`,
        `${date}T16:00:00.000Z`,
        `${date}T10:00:00.000Z`,
      );

  it("appears after partnerDays since the last completed visit, uses the organization name", async () => {
    partner();
    visit("completed", day(-70));
    const r = await list("?filter=other");
    expect(cards(r)).toHaveLength(1);
    expect(cards(r)[0]).toMatchObject({
      name: "Maple Court Apartments",
      partnerInquiryId: "PM-AAAAAAAA",
    });
  });
  it("an upcoming visit, an ended partnership or a recent visit suppress it", async () => {
    partner();
    visit("completed", day(-70), "V-AAAAAAAA");
    visit("confirmed", day(10), "V-BBBBBBBB");
    expect(cards(await list())).toHaveLength(0);
    raw().prepare("DELETE FROM visits WHERE id = 'V-BBBBBBBB'").run();
    expect(cards(await list())).toHaveLength(1);
    raw()
      .prepare("UPDATE inquiries SET partner_stage = 'not_proceeding' WHERE id = 'PM-AAAAAAAA'")
      .run();
    expect(cards(await list())).toHaveLength(0);
  });
});

describe("consolidation and privacy", () => {
  it("same name AND same phone is one card; duplicate names with different contacts are separate", async () => {
    addDone(100, { id: "Q-AAAAAAAA" });
    addDone(120, { id: "Q-BBBBBBBB" });
    expect(cards(await list())).toHaveLength(1);
    addDone(100, { id: "Q-CCCCCCCC", phone: "(770) 555-0999" });
    const r = await list();
    expect(cards(r)).toHaveLength(2);
    expect(cards(r).map((c) => [c.cardId, c.possibleRelated])).toEqual([
      ["Q-AAAAAAAA", 1],
      ["Q-CCCCCCCC", 2],
    ]); // counted, never merged
    expect(cards(r).every((c) => c.possibleRelated >= 1)).toBe(true);
  });

  it("a shared phone or email with a different name never exposes the other person", async () => {
    addDone(100, { id: "Q-AAAAAAAA", name: "Alex Hart", email: "shared@example.com" });
    addInq({
      id: "Q-BBBBBBBB",
      name: "Blair Hart",
      status: "completed",
      completedOn: day(-100),
      email: "shared@example.com",
    });
    const r = await list();
    expect(cards(r)).toHaveLength(2);
    for (const c of cards(r)) {
      expect(c.possibleRelated).toBe(1);
      const other = c.name === "Alex Hart" ? "Blair" : "Alex";
      expect(JSON.stringify(c)).not.toContain(other);
    }
  });

  it("responses carry no email, no phone number and no notes", async () => {
    addDone(100, { email: "private@example.com", details: { notes: "gate code 1234" } });
    const r = await list();
    expect(r.text).not.toMatch(/private@example\.com|555|gate code|7705550100/);
  });
});

describe("owner actions", () => {
  async function seeded() {
    const id = addDone(100);
    return { id, key: `returning:${id}:${day(-100)}` };
  }
  it("dismiss hides it for good (time passing never regenerates it), a new job is a new key", async () => {
    const { id, key } = await seeded();
    expect((await act(key, "dismiss")).json).toMatchObject({ ok: true, state: "dismissed" });
    expect(cards(await list())).toHaveLength(0);
    NOW = new Date("2027-06-01T15:00:00Z");
    expect(cards(await list())).toHaveLength(0);
    raw().prepare("UPDATE inquiries SET completed_on = ? WHERE id = ?").run("2027-01-01", id);
    expect(keyOf(cards(await list())[0])).toBe(`returning:${id}:2027-01-01`);
  });

  it("mark as reached out also never comes back; opening nothing marks nothing", async () => {
    const { key } = await seeded();
    expect(count("opportunity_state")).toBe(0); // listing/viewing writes no state
    await list();
    expect(count("opportunity_state")).toBe(0);
    expect((await act(key, "reached_out")).json.state).toBe("reached_out");
    expect(cards(await list())).toHaveLength(0);
  });

  it("snooze persists across requests, hides until its date and is re-evaluated on return", async () => {
    const { id, key } = await seeded();
    const until = day(3);
    expect((await act(key, "snooze", { untilDate: until })).json).toMatchObject({
      state: "snoozed",
      untilDate: until,
    });
    expect(cards(await list())).toHaveLength(0);
    NOW = new Date(`${day(2)}T15:00:00Z`);
    expect(cards(await list())).toHaveLength(0);
    NOW = new Date(`${day(3)}T15:00:00Z`);
    expect(cards(await list())).toHaveLength(1);
    // back, but the customer booked meanwhile: re-evaluation drops it
    addAppt(id, { createdAt: new Date(`${day(3)}T15:00:00Z`).toISOString(), localDate: day(9) });
    expect(cards(await list())).toHaveLength(0);
  });

  it("the same requestId twice has the effect once and answers the same", async () => {
    const { key } = await seeded();
    const body = { key, action: "snooze", untilDate: day(2), requestId: "req-same-0001" };
    const a = await call("POST", "/api/owner/opportunities/action", body);
    const b = await call("POST", "/api/owner/opportunities/action", body);
    expect(a.status).toBe(200);
    expect(b.json).toEqual(a.json);
    expect(count("opportunity_state")).toBe(1);
  });

  it("a late duplicate can never undo a dismissal", async () => {
    const { key } = await seeded();
    const snooze = { key, action: "snooze", untilDate: day(2), requestId: "req-snooze-001" };
    await call("POST", "/api/owner/opportunities/action", snooze);
    await act(key, "dismiss");
    const late = await call("POST", "/api/owner/opportunities/action", snooze);
    expect(late.json.state).toBe("dismissed");
    expect(one("SELECT state FROM opportunity_state WHERE key = ?", key).state).toBe("dismissed");
  });

  it("validates input: key, action, request id, snooze date (Georgia date, not past, <= 1 year)", async () => {
    const { key } = await seeded();
    const bad = async (b: object) =>
      (await call("POST", "/api/owner/opportunities/action", b)).status;
    expect(await bad({ key: "nope", action: "dismiss", requestId: rid() })).toBe(422);
    expect(await bad({ key, action: "delete", requestId: rid() })).toBe(422);
    expect(await bad({ key, action: "dismiss", requestId: "x" })).toBe(422);
    expect(await bad({ key, action: "snooze", requestId: rid() })).toBe(422); // date required
    expect(await bad({ key, action: "snooze", untilDate: day(-1), requestId: rid() })).toBe(422);
    expect(await bad({ key, action: "snooze", untilDate: "2026-02-30", requestId: rid() })).toBe(
      422,
    );
    expect(await bad({ key, action: "snooze", untilDate: day(400), requestId: rid() })).toBe(422);
    expect(await bad({ key, action: "reached_out", untilDate: "soon", requestId: rid() })).toBe(
      422,
    );
    expect(
      await bad({ key: key.replace(/Q-\w+/, "Q-ZZZZZZZZ"), action: "dismiss", requestId: rid() }),
    ).toBe(404);
    expect(count("opportunity_state")).toBe(0);
  });

  it("Georgia date decides 'today' for a snooze: late evening in Georgia is still today", async () => {
    const { key } = await seeded();
    NOW = new Date("2026-12-10T04:30:00Z"); // 23:30 on Dec 9 in Georgia
    expect((await act(key, "snooze", { untilDate: "2026-12-09" })).status).toBe(200);
    NOW = new Date("2026-12-10T05:30:00Z"); // 00:30 on Dec 10
    const k2 = `returning:${addDone(100, { name: "Z", phone: "(770) 555-0777" })}:${day(-100)}`;
    expect((await act(k2, "snooze", { untilDate: "2026-12-09" })).status).toBe(422);
  });

  it("state and action rows hold ids, keys and dates only (no names, phones, emails)", async () => {
    const { key } = await seeded();
    await act(key, "snooze", { untilDate: day(2) });
    await call("POST", "/api/owner/opportunities/restriction", {
      inquiryId: key.split(":")[1],
      restricted: true,
    });
    const dump = JSON.stringify([
      raw().prepare("SELECT * FROM opportunity_state").all(),
      raw().prepare("SELECT * FROM opportunity_restriction").all(),
      raw().prepare("SELECT * FROM audit_log").all(),
    ]);
    expect(dump).not.toMatch(/Jordan|Rivers|555|@/);
  });
});

describe("Georgia date boundaries (including daylight saving)", () => {
  it("a threshold flips at Georgia midnight, not UTC midnight", async () => {
    addDone(90);
    NOW = new Date("2026-12-09T04:59:00Z"); // Dec 8, 23:59 EST: 89 days
    expect(cards(await list())).toHaveLength(0);
    NOW = new Date("2026-12-09T05:00:00Z"); // Dec 9, 00:00 EST: 90 days
    expect(cards(await list())).toHaveLength(1);
  });
  it("quote dates use the Georgia calendar day across spring-forward and fall-back", async () => {
    const at = async (iso: string) => {
      raw().exec("DELETE FROM quotes; DELETE FROM inquiries;");
      NOW = new Date("2027-01-20T15:00:00Z");
      const id = addInq({ status: "quoted" });
      addQuote(id, { at: iso });
      return keyOf(cards(await list())[0]).split(":")[2];
    };
    expect(await at("2026-03-08T04:30:00Z")).toBe("2026-03-07"); // 23:30 EST, the night before spring-forward
    expect(await at("2026-03-08T05:30:00Z")).toBe("2026-03-08"); // 00:30 EST
    expect(await at("2026-03-09T03:30:00Z")).toBe("2026-03-08"); // 23:30 EDT
    expect(await at("2026-11-01T03:30:00Z")).toBe("2026-10-31"); // 23:30 EDT, the night before fall-back
    expect(await at("2026-11-01T05:30:00Z")).toBe("2026-11-01"); // 01:30 EDT
    expect(await at("2026-11-01T06:30:00Z")).toBe("2026-11-01"); // 01:30 EST (the repeated hour)
    expect(await at("2026-11-02T04:30:00Z")).toBe("2026-11-01"); // 23:30 EST
  });
});

describe("restrictions", () => {
  it("a restricted customer vanishes from opportunities only; the record, schedule and history stay", async () => {
    const id = addDone(100);
    const other = addDone(100, { name: "Sam Lee", phone: "(770) 555-0555" });
    const a = addAppt(id, { status: "completed", localDate: day(-50) });
    expect(
      (
        await call("POST", "/api/owner/opportunities/restriction", {
          inquiryId: id,
          restricted: true,
        })
      ).json,
    ).toEqual({ ok: true, inquiryId: id, restricted: true });
    const r = await list();
    expect(cards(r).map((c) => c.inquiryId)).toEqual([other]);
    expect(
      (await call("GET", `/api/owner/opportunities/restriction?inquiryId=${id}`)).json.restricted,
    ).toBe(true);
    expect((await call("GET", `/api/owner/inquiries/${id}`)).json.inquiry.name).toBe(
      "Jordan Rivers",
    );
    expect(one("SELECT status FROM appointments WHERE id = ?", a).status).toBe("completed");
    expect(one("SELECT completed_on c FROM inquiries WHERE id = ?", id).c).toBe(day(-100));
    // setting twice is harmless; clearing restores it
    await call("POST", "/api/owner/opportunities/restriction", { inquiryId: id, restricted: true });
    expect(count("opportunity_restriction")).toBe(1);
    await call("POST", "/api/owner/opportunities/restriction", {
      inquiryId: id,
      restricted: false,
    });
    expect(cards(await list())).toHaveLength(2);
    expect(count("opportunity_restriction")).toBe(0);
  });
  it("validates the record id and the flag", async () => {
    const p = (b: object) => call("POST", "/api/owner/opportunities/restriction", b);
    expect((await p({ inquiryId: "bad", restricted: true })).status).toBe(422);
    expect((await p({ inquiryId: "Q-AAAAAAAA", restricted: "yes" })).status).toBe(422);
    expect((await p({ inquiryId: "Q-AAAAAAAA", restricted: true })).status).toBe(404);
  });
});

describe("settings", () => {
  const put = (b: unknown) => call("PUT", "/api/owner/opportunities/settings", b);
  it("defaults, persistence, validation, restoring defaults and disabling a category", async () => {
    expect((await call("GET", "/api/owner/opportunities/settings")).json.settings).toEqual(
      DEFAULT_OPPORTUNITY_SETTINGS,
    );
    const mine = {
      ...DEFAULT_OPPORTUNITY_SETTINGS,
      returningDays: 30 as const,
      enabled: { ...DEFAULT_OPPORTUNITY_SETTINGS.enabled },
    };
    addDone(40);
    expect(cards(await list())).toHaveLength(1 - 1); // 90-day default: not yet
    expect((await put(mine)).status).toBe(200);
    expect(
      (await call("GET", "/api/owner/opportunities/settings")).json.settings.returningDays,
    ).toBe(30);
    expect(cards(await list())).toHaveLength(1);
    expect((await list()).json.settings.returningDays).toBe(30);
    // invalid values change nothing
    expect((await put({ ...mine, returningDays: 45 })).status).toBe(422);
    expect((await put({ ...mine, enabled: { returning: true } })).status).toBe(422);
    expect((await put("nope")).status).toBe(422);
    expect(
      (await call("GET", "/api/owner/opportunities/settings")).json.settings.returningDays,
    ).toBe(30);
    // unknown fields are not stored
    await put({ ...mine, extra: "x", enabled: { ...mine.enabled, extra: true } });
    expect(
      JSON.parse(one("SELECT value v FROM settings WHERE key = 'opportunity_settings'").v),
    ).toEqual(mine);
    // disabling a category
    await put({ ...mine, enabled: { ...mine.enabled, returning: false } });
    expect(cards(await list())).toHaveLength(0);
    // restoring defaults keeps the owner's decisions (history)
    const key = `returning:${one("SELECT id FROM inquiries").id}:${day(-40)}`;
    await put(mine);
    await act(key, "dismiss");
    await put(DEFAULT_OPPORTUNITY_SETTINGS);
    expect((await call("GET", "/api/owner/opportunities/settings")).json.settings).toEqual(
      DEFAULT_OPPORTUNITY_SETTINGS,
    );
    expect(count("opportunity_state")).toBe(1);
  });
  it("a corrupt stored value falls back to the defaults", async () => {
    raw().exec(
      "INSERT INTO settings (key, value, updated_at) VALUES ('opportunity_settings','{oops','t')",
    );
    expect((await call("GET", "/api/owner/opportunities/settings")).json.settings).toEqual(
      DEFAULT_OPPORTUNITY_SETTINGS,
    );
  });
});

describe("filters, paging and parameters", () => {
  it("validates filter, limit and cursor; pages are stable and complete", async () => {
    for (let i = 0; i < 7; i++) addDone(100 + i, { name: `P${i}`, phone: `(770) 555-10${i}0` });
    expect((await list("?filter=bogus")).status).toBe(400);
    expect((await list("?limit=0")).status).toBe(400);
    expect((await list("?limit=51")).status).toBe(400);
    expect((await list("?cursor=abc")).status).toBe(400);
    const seen: string[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const r = await list(`?limit=3${cursor ? `&cursor=${cursor}` : ""}`);
      seen.push(...cards(r).map((c) => c.cardId));
      expect(r.json.counts.all).toBe(7);
      cursor = r.json.nextCursor;
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
    expect((await list("?filter=quote")).json.cards).toHaveLength(0);
  });
});

describe("retention: no orphans", () => {
  async function withState() {
    const id = addDone(100);
    await act(`returning:${id}:${day(-100)}`, "dismiss");
    await call("POST", "/api/owner/opportunities/restriction", { inquiryId: id, restricted: true });
    expect(count("opportunity_state")).toBe(1);
    expect(count("opportunity_restriction")).toBe(1);
    return id;
  }
  it("deleting a customer removes its opportunity state and restriction", async () => {
    const id = await withState();
    const keep = addDone(100, { name: "Keep", phone: "(770) 555-0888" });
    await act(`returning:${keep}:${day(-100)}`, "dismiss");
    expect((await call("DELETE", `/api/owner/inquiries/${id}`)).status).toBe(200);
    expect(count("opportunity_state", "inquiry_id = ?".replace("?", `'${id}'`))).toBe(0);
    expect(count("opportunity_restriction")).toBe(0);
    expect(count("opportunity_state")).toBe(1); // someone else's decision stays
  });
  it("the scheduled purge of expired records removes them too, and sweeps stray rows", async () => {
    const id = await withState();
    raw().prepare("UPDATE inquiries SET updated_at = '2020-01-01T00:00:00Z' WHERE id = ?").run(id);
    raw().exec(
      "INSERT INTO opportunity_state (key, inquiry_id, category, state, updated_at) VALUES ('returning:Q-ORPHAN00:2026-01-01','Q-ORPHAN00','returning','dismissed','t')",
    );
    await purgeExpired(env, NOW);
    expect(count("inquiries")).toBe(0);
    expect(count("opportunity_state")).toBe(0);
    expect(count("opportunity_restriction")).toBe(0);
  });
});

describe("dataset sizes: bounded queries", () => {
  function seed(total: number) {
    raw().exec("BEGIN");
    const ins = raw().prepare(
      `INSERT INTO inquiries (id, submission_id, kind, status, name, phone, email, location, details, created_at, updated_at, phone_norm, completed_on, completed_service, completed_amount_cents)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    const q = raw().prepare(
      "INSERT INTO quotes (inquiry_id, status, final_cents, communicated_at, created_at, updated_at) VALUES (?,?,?,?,?,?)",
    );
    for (let i = 0; i < total; i++) {
      const id = `Q-${String(i + 1).padStart(8, "0")}`;
      const phone = `770555${String(1000 + i).slice(-4)}`;
      const t = i % 3; // completed / quoted / new
      ins.run(
        id,
        `s${i}`,
        "quote",
        t === 0 ? "completed" : t === 1 ? "quoted" : "new",
        `Person ${i}`,
        phone,
        "",
        "GA",
        i % 5 === 0 ? '{"recurring":true}' : "{}",
        `2026-0${1 + (i % 9)}-15T00:00:00Z`,
        "2026-01-01T00:00:00Z",
        phone,
        t === 0 ? day(-(30 + (i % 300))) : null,
        t === 0 ? "Interior" : null,
        t === 0 ? 15000 : null,
      );
      if (t === 1)
        q.run(
          id,
          "communicated",
          12000,
          `2026-11-${String(1 + (i % 28)).padStart(2, "0")}T15:00:00Z`,
          "t",
          "t",
        );
    }
    raw().exec("COMMIT");
  }
  for (const size of [0, 50, 500, 3000]) {
    it(`${size} records: fixed number of queries, bounded page, timing recorded`, async () => {
      seed(size);
      await list(); // warm: schema guard and the proven-schema cache
      const inner = env.DB;
      let queries = 0;
      env.DB = {
        prepare: (s: string) => {
          queries++;
          return inner.prepare(s);
        },
        batch: (s: any) => {
          queries++;
          return inner.batch(s);
        },
      } as any;
      const t0 = performance.now();
      const r = await list("?limit=50");
      const ms = performance.now() - t0;
      const t1 = performance.now();
      const sum = await call("GET", "/api/owner/opportunities/summary");
      const msSum = performance.now() - t1;
      console.info(
        `[opportunities] records=${size} cards=${r.json.counts.all} list=${(queries / 2) | 0}q ${ms.toFixed(1)}ms summary ${msSum.toFixed(1)}ms`,
      );
      expect(r.status).toBe(200);
      expect(cards(r).length).toBeLessThanOrEqual(50);
      expect(sum.json.total).toBe(r.json.counts.all);
      // the same small, fixed set of queries whatever the size (settings + 3 records + quotes + appointments + visits + states + restrictions, + guard)
      expect(queries).toBeLessThanOrEqual(2 * 12);
      expect(ms).toBeLessThan(5000);
      if (size === 0) expect(r.json.counts.all).toBe(0);
      if (size >= 500) expect(r.json.counts.all).toBeGreaterThan(0);
    });
  }
});
